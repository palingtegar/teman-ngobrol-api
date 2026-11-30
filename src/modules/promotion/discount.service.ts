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

  getDiscount = async (id: number) => {
    const discount = await this.prisma.discount.findUnique({
      where: { id },
      include: discountInclude,
    });
    if (!discount) throw new ApiError("promotion.discountNotFound", 404);
    return toDiscountView(discount);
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
   * Placeholder target attachment — akan disambungkan ke Event / Product saat modulnya dibuat.
   */
  updateDiscountTargets = async (id: number, _body: DiscountTargetsDTO) => {
    const discount = await this.prisma.discount.findFirst({
      where: { id, deletedAt: null },
    });
    if (!discount) throw new ApiError("promotion.discountNotFound", 404);
    return this.getDiscount(id);
  };

  /** Hapus lunak. */
  deleteDiscount = async (id: number) => {
    const { count } = await this.prisma.discount.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isActive: false },
    });
    if (count === 0) throw new ApiError("promotion.discountNotFound", 404);
    return { id };
  };
}
