import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { pickTranslation } from "../../utils/translations";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { GetProductsDTO } from "./dto/get-products.dto";

const productInclude = {
  variants: {
    where: { deletedAt: null },
    orderBy: [{ order: "asc" as const }, { id: "asc" as const }],
    select: {
      id: true,
      name: true,
      price: true,
      isActive: true,
      discount: {
        select: { id: true, deletedAt: true, translations: true },
      },
    },
  },
} satisfies Prisma.ProductInclude;
type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

const PRODUCT_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => Prisma.ProductOrderByWithRelationInput
> = {
  createdAt: (d) => ({ createdAt: d }),
  title: (d) => ({ title: d }),
};

const toProductOptionView = (row: ProductRow) => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  type: row.type,
  status: row.status,
  variants: row.variants.map((variant) => ({
    id: variant.id,
    name: variant.name,
    price: variant.price,
    isActive: variant.isActive,
    discount:
      variant.discount && !variant.discount.deletedAt
        ? {
            id: variant.discount.id,
            name: pickTranslation(variant.discount.translations)?.name ?? null,
          }
        : null,
  })),
});

/** Produk lintas jenis (Event, Produk Digital, Merch) untuk kebutuhan admin. */
@injectable()
export class ProductService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  getProducts = async (dto: GetProductsDTO) => {
    const { page, take, sortBy, sortOrder, type } = dto;
    const search = dto.search?.trim();

    const where: Prisma.ProductWhereInput = {
      type,
      deletedAt: null,
      ...(search && {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { slug: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      PRODUCT_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [products, count] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: products.map(toProductOptionView),
      meta: this.paginationService.generateMeta({ page, take, count }),
    };
  };
}
