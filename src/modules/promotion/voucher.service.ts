import { injectable } from "tsyringe";
import { Prisma, VoucherTarget } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { assertLocales, pickTranslation } from "../../utils/translations";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { GetVoucherRedemptionsDTO } from "./dto/get-voucher-redemptions.dto";
import { GetVouchersDTO } from "./dto/get-vouchers.dto";
import { CreateVoucherDTO, UpdateVoucherDTO } from "./dto/voucher.dto";
import { assertVoucherValue, assertWindow } from "./promotion-rules";
import { promotionState, statesWhere } from "./promotion-state";

const voucherInclude = {
  translations: true,
  products: {
    orderBy: { createdAt: "asc" },
    select: {
      product: {
        select: { id: true, title: true, slug: true, type: true, status: true },
      },
    },
  },
} satisfies Prisma.VoucherInclude;
type VoucherRow = Prisma.VoucherGetPayload<{ include: typeof voucherInclude }>;

export const toVoucherView = (voucher: VoucherRow, now: Date = new Date()) => {
  const translation = pickTranslation(voucher.translations);
  return {
    id: voucher.id,
    publicId: voucher.publicId,
    code: voucher.code,
    target: voucher.target,
    name: translation?.name ?? null,
    description: translation?.description ?? null,
    terms: translation?.terms ?? null,
    type: voucher.type,
    value: voucher.value,
    maxAmount: voucher.maxAmount,
    minSubtotal: voucher.minSubtotal,
    usageLimit: voucher.usageLimit,
    usedCount: voucher.usedCount,
    perUserLimit: voucher.perUserLimit,
    stackWithDiscount: voucher.stackWithDiscount,
    // Kosong = berlaku untuk semua produk sejenis `target`.
    products: voucher.products.map((row) => row.product),
    startsAt: voucher.startsAt,
    endsAt: voucher.endsAt,
    isActive: voucher.isActive,
    state: promotionState(voucher, now),
    translations: voucher.translations.map(
      ({ locale, name, description, terms }) => ({
        locale,
        name,
        description,
        terms,
      }),
    ),
    createdById: voucher.createdById,
    createdAt: voucher.createdAt,
    updatedAt: voucher.updatedAt,
    deletedAt: voucher.deletedAt,
  };
};

type VoucherOrder = Prisma.VoucherOrderByWithRelationInput;
const VOUCHER_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => VoucherOrder
> = {
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
  startsAt: (d) => ({ startsAt: { sort: d, nulls: "last" } }),
  endsAt: (d) => ({ endsAt: { sort: d, nulls: "last" } }),
  usedCount: (d) => ({ usedCount: d }),
  value: (d) => ({ value: d }),
  code: (d) => ({ code: d }),
};

const redemptionInclude = {
  user: { select: { id: true, email: true, fullName: true } },
  order: {
    select: {
      publicId: true,
      orderNo: true,
      status: true,
      subtotal: true,
      discountAmount: true,
      total: true,
      paidAt: true,
      items: {
        orderBy: { id: "asc" },
        take: 1,
        select: {
          itemType: true,
          itemName: true,
        },
      },
    },
  },
} satisfies Prisma.VoucherRedemptionInclude;
type RedemptionRow = Prisma.VoucherRedemptionGetPayload<{
  include: typeof redemptionInclude;
}>;

type RedemptionOrder = Prisma.VoucherRedemptionOrderByWithRelationInput;
const REDEMPTION_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => RedemptionOrder
> = {
  createdAt: (d) => ({ createdAt: d }),
  discountAmount: (d) => ({ discountAmount: d }),
};

const toRedemptionView = (redemption: RedemptionRow) => ({
  id: redemption.id,
  status: redemption.status,
  discountAmount: redemption.discountAmount,
  releaseReason: redemption.releaseReason,
  createdAt: redemption.createdAt,
  updatedAt: redemption.updatedAt,
  user: redemption.user,
  order: {
    publicId: redemption.order.publicId,
    orderNo: redemption.order.orderNo,
    status: redemption.order.status,
    subtotal: redemption.order.subtotal,
    discountAmount: redemption.order.discountAmount,
    total: redemption.order.total,
    paidAt: redemption.order.paidAt,
    itemType: redemption.order.items[0]?.itemType ?? null,
    itemName: redemption.order.items[0]?.itemName ?? null,
  },
});

const normalizeCode = (code: string) => code.trim().toUpperCase();

/** Voucher: kode promo dengan jadwal dan batas pemakaian. */
@injectable()
export class VoucherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  getVouchers = async (dto: GetVouchersDTO) => {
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
      productId,
    } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const product = productId
      ? await this.prisma.product.findUnique({
          where: { id: productId },
          select: { id: true, type: true },
        })
      : null;
    if (productId && !product)
      throw new ApiError("promotion.productNotFound", 404);

    const where: Prisma.VoucherWhereInput = {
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
        OR: [
          { code: { contains: search, mode: "insensitive" } },
          {
            translations: {
              some: { name: { contains: search, mode: "insensitive" } },
            },
          },
        ],
      }),
      ...(product && { target: product.type }),
      AND: [
        ...(product
          ? [
              {
                OR: [
                  { products: { none: {} } },
                  { products: { some: { productId: product.id } } },
                ],
              },
            ]
          : []),
        ...(state?.length ? [statesWhere(state, now)] : []),
      ],
    };

    const orderBy = buildOrderBy(
      VOUCHER_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs: { skip?: number; take?: number } = all
      ? {}
      : { skip: (page - 1) * take, take };

    const [vouchers, count] = await Promise.all([
      this.prisma.voucher.findMany({
        where,
        include: voucherInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.voucher.count({ where }),
    ]);

    return {
      data: vouchers.map((voucher) => toVoucherView(voucher, now)),
      meta: this.paginationService.generateMeta({
        page,
        take: all ? count : take,
        count,
      }),
    };
  };

  getVoucher = async (id: number) => {
    const voucher = await this.prisma.voucher.findUnique({
      where: { id },
      include: voucherInclude,
    });
    if (!voucher) throw new ApiError("promotion.voucherNotFound", 404);
    return toVoucherView(voucher);
  };

  /**
   * Riwayat pemakaian: pembeli, tagihan, dan statusnya (RESERVED ditahan, CONSUMED
   * terpakai, RELEASED dikembalikan). Baris demo dengan `used_count` tanpa redemption
   * tidak muncul di sini.
   */
  getVoucherRedemptions = async (
    voucherId: number,
    dto: GetVoucherRedemptionsDTO,
  ) => {
    const exists = await this.prisma.voucher.findUnique({
      where: { id: voucherId },
      select: { id: true },
    });
    if (!exists) throw new ApiError("promotion.voucherNotFound", 404);

    const { page, take, all, sortBy, sortOrder, status } = dto;
    const search = dto.search?.trim();

    const where: Prisma.VoucherRedemptionWhereInput = {
      voucherId,
      ...(status?.length && { status: { in: status } }),
      ...(search && {
        user: {
          OR: [
            { email: { contains: search, mode: "insensitive" } },
            { fullName: { contains: search, mode: "insensitive" } },
          ],
        },
      }),
    };

    const orderBy = buildOrderBy(
      REDEMPTION_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs: { skip?: number; take?: number } = all
      ? {}
      : { skip: (page - 1) * take, take };

    const [redemptions, count] = await Promise.all([
      this.prisma.voucherRedemption.findMany({
        where,
        include: redemptionInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.voucherRedemption.count({ where }),
    ]);

    return {
      data: redemptions.map(toRedemptionView),
      meta: this.paginationService.generateMeta({
        page,
        take: all ? count : take,
        count,
      }),
    };
  };

  getVoucherByCode = async (code: string) => {
    const voucher = await this.prisma.voucher.findUnique({
      where: { code: normalizeCode(code) },
      include: voucherInclude,
    });
    if (!voucher) throw new ApiError("promotion.voucherNotFound", 404);
    return toVoucherView(voucher);
  };

  createVoucher = async (body: CreateVoucherDTO, actorId: number) => {
    assertLocales(body.translations);
    const value = body.value ?? 0;
    assertVoucherValue(body.type, value);
    assertWindow({
      startsAt: body.startsAt ?? null,
      endsAt: body.endsAt ?? null,
    });

    return this.prisma.$transaction(async (tx) => {
      const codeTaken = await tx.voucher.findUnique({
        where: { code: body.code },
        select: { id: true },
      });
      if (codeTaken) throw new ApiError("promotion.voucherCodeTaken", 409);
      await this.assertScopeProducts(
        tx,
        body.target ?? "TICKET",
        body.productIds,
      );

      const created = await tx.voucher.create({
        data: {
          code: body.code,
          target: body.target ?? "TICKET",
          type: body.type,
          value,
          maxAmount: body.maxAmount ?? null,
          minSubtotal: body.minSubtotal ?? null,
          usageLimit: body.usageLimit ?? null,
          perUserLimit: body.perUserLimit ?? 1,
          stackWithDiscount: body.stackWithDiscount ?? true,
          startsAt: body.startsAt ?? null,
          endsAt: body.endsAt ?? null,
          isActive: body.isActive ?? true,
          createdById: actorId,
          translations: {
            create: body.translations.map((translation) => ({
              locale: translation.locale,
              name: translation.name,
              description: translation.description ?? null,
              terms: translation.terms ?? null,
            })),
          },
          ...(body.productIds?.length && {
            products: {
              create: body.productIds.map((productId) => ({ productId })),
            },
          }),
        },
        include: voucherInclude,
      });
      return toVoucherView(created);
    });
  };

  updateVoucher = async (id: number, body: UpdateVoucherDTO) => {
    if (body.translations) assertLocales(body.translations);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.voucher.findFirst({
        where: { id, deletedAt: null },
      });
      if (!current) throw new ApiError("promotion.voucherNotFound", 404);

      const type = body.type ?? current.type;
      const value = body.value ?? current.value;
      assertVoucherValue(type, value);
      assertWindow({
        startsAt:
          body.startsAt === undefined ? current.startsAt : body.startsAt,
        endsAt: body.endsAt === undefined ? current.endsAt : body.endsAt,
      });
      if (
        body.usageLimit !== undefined &&
        body.usageLimit !== null &&
        body.usageLimit < current.usedCount
      ) {
        throw new ApiError("promotion.usageLimitBelowUsed", 400, {
          used: current.usedCount,
        });
      }

      await tx.voucher.update({
        where: { id },
        data: {
          type,
          value,
          ...(body.maxAmount !== undefined && { maxAmount: body.maxAmount }),
          ...(body.minSubtotal !== undefined && {
            minSubtotal: body.minSubtotal,
          }),
          ...(body.usageLimit !== undefined && { usageLimit: body.usageLimit }),
          ...(body.perUserLimit !== undefined && {
            perUserLimit: body.perUserLimit,
          }),
          ...(body.stackWithDiscount !== undefined && {
            stackWithDiscount: body.stackWithDiscount,
          }),
          ...(body.startsAt !== undefined && { startsAt: body.startsAt }),
          ...(body.endsAt !== undefined && { endsAt: body.endsAt }),
          ...(body.isActive !== undefined && { isActive: body.isActive }),
        },
      });
      if (body.productIds) {
        await this.assertScopeProducts(tx, current.target, body.productIds);
        await tx.voucherProduct.deleteMany({ where: { voucherId: id } });
        await tx.voucherProduct.createMany({
          data: body.productIds.map((productId) => ({
            voucherId: id,
            productId,
          })),
        });
      }
      if (body.translations) {
        await tx.voucherTranslation.deleteMany({ where: { voucherId: id } });
        await tx.voucherTranslation.createMany({
          data: body.translations.map((translation) => ({
            voucherId: id,
            locale: translation.locale,
            name: translation.name,
            description: translation.description ?? null,
            terms: translation.terms ?? null,
          })),
        });
      }
      return toVoucherView(
        await tx.voucher.findUniqueOrThrow({
          where: { id },
          include: voucherInclude,
        }),
      );
    });
  };

  /** Produk batasan voucher harus ada, belum dihapus, dan sejenis dengan target. */
  private assertScopeProducts = async (
    tx: Prisma.TransactionClient,
    target: VoucherTarget,
    productIds?: number[],
  ) => {
    if (!productIds?.length) return;
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, deletedAt: null },
      select: { type: true },
    });
    if (products.length !== productIds.length)
      throw new ApiError("promotion.productNotFound", 404);
    if (products.some((product) => product.type !== target))
      throw new ApiError("promotion.targetMismatch", 400);
  };

  /** Hapus lunak; kode tetap tercadangkan supaya tidak dipakai ulang. */
  deleteVoucher = async (id: number) => {
    const { count } = await this.prisma.voucher.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isActive: false },
    });
    if (count === 0) throw new ApiError("promotion.voucherNotFound", 404);
    return { id };
  };
}
