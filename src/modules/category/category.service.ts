import { injectable } from "tsyringe";
import { Prisma, ProductType } from "../../generated/prisma/client";
import { t } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { CreateCategoryDTO, UpdateCategoryDTO } from "./dto/category.dto";
import { GetAdminCategoriesDTO } from "./dto/get-categories.dto";

/** Kolom satu kategori + jumlah produk (belum dihapus) yang memakainya. */
const categorySelect = {
  id: true,
  publicId: true,
  slug: true,
  name: true,
  description: true,
  productType: true,
  parentId: true,
  order: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: { products: { where: { product: { deletedAt: null } } } },
  },
} satisfies Prisma.CategorySelect;
type CategoryRow = Prisma.CategoryGetPayload<{ select: typeof categorySelect }>;

const toCategoryView = ({ _count, ...row }: CategoryRow) => ({
  ...row,
  productCount: _count.products,
});

type CategoryOrder = Prisma.CategoryOrderByWithRelationInput;
const CATEGORY_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => CategoryOrder
> = {
  order: (d) => ({ order: d }),
  name: (d) => ({ name: d }),
  createdAt: (d) => ({ createdAt: d }),
};

/** Master data kategori produk (pohon 2 tingkat: induk -> subkategori). */
@injectable()
export class CategoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  getAdminCategories = async (dto: GetAdminCategoriesDTO) => {
    const { page, take, sortBy, sortOrder, productType, status } = dto;
    const search = dto.search?.trim();

    // Syarat untuk satu baris (induk atau anak); induk ikut tampil bila anaknya cocok.
    const match: Prisma.CategoryWhereInput = {
      deletedAt: null,
      ...(status === "active" && { isActive: true }),
      ...(status === "inactive" && { isActive: false }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { slug: { contains: search, mode: "insensitive" } },
        ],
      }),
    };
    const filtered = status !== "all" || !!search;

    const where: Prisma.CategoryWhereInput = {
      parentId: null,
      deletedAt: null,
      ...(productType && {
        productType: productType === "SHARED" ? null : productType,
      }),
      ...(filtered && {
        OR: [match, { children: { some: match } }],
      }),
    };

    const orderBy = buildOrderBy(
      CATEGORY_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "order",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [categories, count] = await Promise.all([
      this.prisma.category.findMany({
        where,
        orderBy,
        ...paginationArgs,
        select: {
          ...categorySelect,
          children: {
            where: filtered ? match : { deletedAt: null },
            orderBy: [{ order: "asc" }, { name: "asc" }],
            select: categorySelect,
          },
        },
      }),
      this.prisma.category.count({ where }),
    ]);

    return {
      data: categories.map(({ children, ...row }) => ({
        ...toCategoryView(row),
        children: children.map(toCategoryView),
      })),
      meta: this.paginationService.generateMeta({ page, take, count }),
    };
  };

  getAdminCategory = async (id: number) => {
    const category = await this.prisma.category.findFirst({
      where: { id, deletedAt: null },
      select: categorySelect,
    });
    if (!category) throw new ApiError("category.notFound", 404);
    return toCategoryView(category);
  };

  createCategory = async (body: CreateCategoryDTO) => {
    const slug = body.slug.trim();
    await this.assertSlugFree(slug);
    const parentId = body.parentId ?? null;
    const productType = body.productType ?? null;
    if (parentId) await this.assertParent(parentId, productType);

    const created = await this.prisma.category.create({
      data: {
        slug,
        name: body.name.trim(),
        description: body.description?.trim() || null,
        productType,
        parentId,
        order: body.order ?? 0,
        isActive: body.isActive ?? true,
      },
      select: categorySelect,
    });
    return toCategoryView(created);
  };

  updateCategory = async (id: number, body: UpdateCategoryDTO) => {
    const current = await this.prisma.category.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        slug: true,
        productType: true,
        parentId: true,
        _count: { select: { children: { where: { deletedAt: null } } } },
      },
    });
    if (!current) throw new ApiError("category.notFound", 404);

    if (body.slug !== undefined && body.slug.trim() !== current.slug)
      await this.assertSlugFree(body.slug.trim());

    const productType =
      body.productType === undefined ? current.productType : body.productType;
    const parentId =
      body.parentId === undefined ? current.parentId : body.parentId;
    if (parentId !== null) {
      if (parentId === id) throw new ApiError("category.invalidParent", 400);
      // Pohon 2 tingkat: kategori yang punya subkategori tetap di level atas.
      if (current._count.children > 0)
        throw new ApiError("category.hasChildren", 409);
      await this.assertParent(parentId, productType);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.category.update({
        where: { id },
        data: {
          ...(body.name !== undefined && { name: body.name.trim() }),
          ...(body.slug !== undefined && { slug: body.slug.trim() }),
          ...(body.description !== undefined && {
            description: body.description?.trim() || null,
          }),
          ...(body.productType !== undefined && { productType }),
          ...(body.parentId !== undefined && { parentId }),
          ...(body.order !== undefined && { order: body.order }),
          ...(body.isActive !== undefined && { isActive: body.isActive }),
        },
        select: categorySelect,
      });
      // Jenis induk berubah: subkategori ikut supaya pohon tetap satu jenis.
      if (body.productType !== undefined && current._count.children > 0)
        await tx.category.updateMany({
          where: { parentId: id, deletedAt: null },
          data: { productType },
        });
      return row;
    });
    return toCategoryView(updated);
  };

  /** Hapus lunak; ditolak bila masih punya subkategori aktif. Relasi produk dilepas. */
  deleteCategory = async (id: number) => {
    const current = await this.prisma.category.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        _count: { select: { children: { where: { deletedAt: null } } } },
      },
    });
    if (!current) throw new ApiError("category.notFound", 404);
    if (current._count.children > 0)
      throw new ApiError("category.hasChildren", 409);

    await this.prisma.$transaction([
      this.prisma.productCategory.deleteMany({ where: { categoryId: id } }),
      this.prisma.category.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false },
      }),
    ]);
    return { message: t("category.deleted") };
  };

  private assertSlugFree = async (slug: string) => {
    // Slug unik termasuk yang terhapus (kolom unik di DB).
    const taken = await this.prisma.category.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (taken) throw new ApiError("category.slugTaken", 409);
  };

  /** Induk harus kategori level atas, belum dihapus, dan jenisnya sama. */
  private assertParent = async (
    parentId: number,
    productType: ProductType | null,
  ) => {
    const parent = await this.prisma.category.findFirst({
      where: { id: parentId, deletedAt: null },
      select: { parentId: true, productType: true },
    });
    if (!parent || parent.parentId !== null)
      throw new ApiError("category.invalidParent", 400);
    if (parent.productType !== productType)
      throw new ApiError("category.typeMismatch", 400);
  };
}
