import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { assertLocales, pickTranslation } from "../../utils/translations";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  CreateDiscountDTO,
  DiscountTargetsDTO,
  UpdateDiscountDTO,
} from "./dto/discount.dto";
import { GetDiscountsDTO } from "./dto/get-discounts.dto";
import { assertDiscountValue, assertWindow } from "./promotion-rules";
import { promotionState, statesWhere } from "./promotion-state";

const discountInclude = {
  translations: true,
  _count: {
    select: { productVariants: { where: { deletedAt: null } } },
  },
} satisfies Prisma.DiscountInclude;
type DiscountRow = Prisma.DiscountGetPayload<{
  include: typeof discountInclude;
}>;

export const toDiscountView = (
  discount: DiscountRow,
  now: Date = new Date(),
) => ({
  id: discount.id,
  publicId: discount.publicId,
  name: pickTranslation(discount.translations)?.name ?? null,
  target: discount.target,
  type: discount.type,
  value: discount.value,
  maxAmount: discount.maxAmount,
  startsAt: discount.startsAt,
  endsAt: discount.endsAt,
  isActive: discount.isActive,
  state: promotionState(discount, now),
  translations: discount.translations.map(({ locale, name }) => ({
    locale,
    name,
  })),
  // Jumlah varian produk (belum dihapus) yang memakai diskon ini.
  variantCount: discount._count.productVariants,
  createdById: discount.createdById,
  createdAt: discount.createdAt,
  updatedAt: discount.updatedAt,
  deletedAt: discount.deletedAt,
});

type DiscountOrder = Prisma.DiscountOrderByWithRelationInput;
const DISCOUNT_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => DiscountOrder
> = {
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
  startsAt: (d) => ({ startsAt: { sort: d, nulls: "last" } }),
  endsAt: (d) => ({ endsAt: { sort: d, nulls: "last" } }),
  value: (d) => ({ value: d }),
};

/** Diskon: potongan harga (persen atau nominal) dengan jadwal. */
@injectable()
export class DiscountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  getDiscounts = async (dto: GetDiscountsDTO) => {
    const {
      page,
      take,
      all,
      sortBy,
      sortOrder,
      deleted,
      type,
      target,
      isActive,
      state,
      createdById,
      createdFrom,
      createdTo,
    } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const where: Prisma.DiscountWhereInput = {
      ...(deleted === "exclude" && { deletedAt: null }),
      ...(deleted === "only" && { deletedAt: { not: null } }),
      ...(type?.length && { type: { in: type } }),
      ...(target?.length && { target: { in: target } }),
      ...(isActive !== undefined && { isActive }),
      ...(createdById !== undefined && { createdById }),
      ...((createdFrom || createdTo) && {
        createdAt: {
          ...(createdFrom && { gte: createdFrom }),
          ...(createdTo && { lte: createdTo }),
        },
      }),
      ...(search && {
        translations: {
          some: { name: { contains: search, mode: "insensitive" } },
        },
      }),
      ...(state?.length && { AND: [statesWhere(state, now)] }),
    };

    const orderBy = buildOrderBy(
      DISCOUNT_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs: { skip?: number; take?: number } = all
      ? {}
      : { skip: (page - 1) * take, take };

    const [discounts, count] = await Promise.all([
      this.prisma.discount.findMany({
        where,
        include: discountInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.discount.count({ where }),
    ]);

    return {
      data: discounts.map((discount) => toDiscountView(discount, now)),
      meta: this.paginationService.generateMeta({
        page,
        take: all ? count : take,
        count,
      }),
    };
  };

  /** Detail diskon + sasaran: produk dan varian yang memakainya. */
  getDiscount = async (id: number) => {
    const [discount, variants] = await Promise.all([
      this.prisma.discount.findUnique({
        where: { id },
        include: discountInclude,
      }),
      this.prisma.productVariant.findMany({
        where: {
          discountId: id,
          deletedAt: null,
          product: { deletedAt: null },
        },
        orderBy: [{ productId: "asc" }, { order: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          price: true,
          isActive: true,
          product: {
            select: {
              id: true,
              title: true,
              slug: true,
              type: true,
              status: true,
            },
          },
        },
      }),
    ]);
    if (!discount) throw new ApiError("promotion.discountNotFound", 404);

    const targets = new Map<
      number,
      (typeof variants)[number]["product"] & {
        variants: Omit<(typeof variants)[number], "product">[];
      }
    >();
    for (const { product, ...variant } of variants) {
      const row = targets.get(product.id) ?? { ...product, variants: [] };
      row.variants.push(variant);
      targets.set(product.id, row);
    }
    return { ...toDiscountView(discount), targets: [...targets.values()] };
  };

  createDiscount = async (body: CreateDiscountDTO, actorId: number) => {
    assertLocales(body.translations);
    assertDiscountValue(body.type, body.value);
    assertWindow({
      startsAt: body.startsAt ?? null,
      endsAt: body.endsAt ?? null,
    });

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.discount.create({
        data: {
          target: body.target ?? "TICKET",
          type: body.type,
          value: body.value,
          maxAmount: body.maxAmount ?? null,
          startsAt: body.startsAt ?? null,
          endsAt: body.endsAt ?? null,
          isActive: body.isActive ?? true,
          createdById: actorId,
          translations: {
            create: body.translations.map((translation) => ({
              locale: translation.locale,
              name: translation.name,
            })),
          },
        },
        include: discountInclude,
      });
      return toDiscountView(created);
    });
  };

  updateDiscount = async (id: number, body: UpdateDiscountDTO) => {
    if (body.translations) assertLocales(body.translations);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.discount.findFirst({
        where: { id, deletedAt: null },
      });
      if (!current) throw new ApiError("promotion.discountNotFound", 404);

      const next = {
        type: body.type ?? current.type,
        value: body.value ?? current.value,
        startsAt:
          body.startsAt === undefined ? current.startsAt : body.startsAt,
        endsAt: body.endsAt === undefined ? current.endsAt : body.endsAt,
      };
      assertDiscountValue(next.type, next.value);
      assertWindow(next);

      await tx.discount.update({
        where: { id },
        data: {
          ...(body.type && { type: body.type }),
          ...(body.value !== undefined && { value: body.value }),
          ...(body.maxAmount !== undefined && { maxAmount: body.maxAmount }),
          ...(body.startsAt !== undefined && { startsAt: body.startsAt }),
          ...(body.endsAt !== undefined && { endsAt: body.endsAt }),
          ...(body.isActive !== undefined && { isActive: body.isActive }),
        },
      });
      if (body.translations) {
        await tx.discountTranslation.deleteMany({ where: { discountId: id } });
        await tx.discountTranslation.createMany({
          data: body.translations.map((translation) => ({
            discountId: id,
            locale: translation.locale,
            name: translation.name,
          })),
        });
      }
      return toDiscountView(
        await tx.discount.findUniqueOrThrow({
          where: { id },
          include: discountInclude,
        }),
      );
    });
  };

  /**
   * Pasang/lepas diskon pada varian produk. Jenis produk harus sama dengan
   * sasaran diskon; varian yang sebelumnya memakai diskon lain langsung diganti.
   */
  updateDiscountTargets = async (id: number, body: DiscountTargetsDTO) => {
    const attach = body.attach ?? [];
    const detach = body.detach ?? [];

    await this.prisma.$transaction(async (tx) => {
      const discount = await tx.discount.findFirst({
        where: { id, deletedAt: null },
        select: { id: true, target: true },
      });
      if (!discount) throw new ApiError("promotion.discountNotFound", 404);

      if (attach.length > 0) {
        const variants = await tx.productVariant.findMany({
          where: { id: { in: attach }, deletedAt: null },
          select: { id: true, product: { select: { type: true } } },
        });
        if (variants.length !== attach.length)
          throw new ApiError("promotion.variantNotFound", 404);
        if (variants.some((v) => v.product.type !== discount.target))
          throw new ApiError("promotion.targetMismatch", 400);
      }

      if (body.replace) {
        await tx.productVariant.updateMany({
          where: { discountId: id, id: { notIn: attach } },
          data: { discountId: null },
        });
      }
      if (detach.length > 0) {
        await tx.productVariant.updateMany({
          where: { discountId: id, id: { in: detach } },
          data: { discountId: null },
        });
      }
      if (attach.length > 0) {
        await tx.productVariant.updateMany({
          where: { id: { in: attach } },
          data: { discountId: id },
        });
      }
    });

    return this.getDiscount(id);
  };

  /** Hapus lunak; varian yang memakainya dilepas supaya harga kembali normal. */
  deleteDiscount = async (id: number) => {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.discount.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date(), isActive: false },
      });
      if (count === 0) throw new ApiError("promotion.discountNotFound", 404);
      await tx.productVariant.updateMany({
        where: { discountId: id },
        data: { discountId: null },
      });
    });
    return { id };
  };
}
