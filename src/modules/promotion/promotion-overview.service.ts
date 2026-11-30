import { injectable } from "tsyringe";
import {
  DiscountTarget,
  OrderType,
  Prisma,
  VoucherRedemptionStatus,
} from "../../generated/prisma/client";
import { pickTranslation } from "../../utils/translations";
import { PrismaService } from "../prisma/prisma.service";
import {
  PROMOTION_STATES,
  PromotionState,
  promotionState,
  runningWhere,
  statesWhere,
} from "./promotion-state";

const SOON_DAYS = 7;
const LIST_TAKE = 5;
/** Voucher dianggap hampir habis bila kuota terpakai >= 80%. */
const NEARLY_EXHAUSTED = 0.8;

const TARGETS = Object.values(DiscountTarget);

type StateCounts = Record<PromotionState, number>;

/**
 * Ringkasan modul Promosi untuk dashboard: status diskon & voucher, cakupan,
 * pemakaian voucher, potongan yang sudah diberikan di pesanan lunas, serta
 * daftar yang perlu perhatian (segera berakhir, kuota hampir habis, terlaris).
 */
@injectable()
export class PromotionOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  getOverview = async () => {
    const now = new Date();
    const soon = new Date(now.getTime() + SOON_DAYS * 24 * 60 * 60 * 1000);
    const discountWhere: Prisma.DiscountWhereInput = { deletedAt: null };
    const voucherWhere: Prisma.VoucherWhereInput = { deletedAt: null };

    const [
      discountStates,
      voucherStates,
      discountTargets,
      voucherTargets,
      scopedVouchers,
      variantsDiscounted,
      variantsRunning,
      redemptions,
      paidImpact,
      discountsEnding,
      vouchersEnding,
      limitedVouchers,
      topRedemptions,
    ] = await Promise.all([
      this.countStates((states) =>
        this.prisma.discount.count({
          where: { ...discountWhere, ...statesWhere(states, now) },
        }),
      ),
      this.countStates((states) =>
        this.prisma.voucher.count({
          where: { ...voucherWhere, ...statesWhere(states, now) },
        }),
      ),
      this.prisma.discount.groupBy({
        by: ["target"],
        where: discountWhere,
        _count: { _all: true },
      }),
      this.prisma.voucher.groupBy({
        by: ["target"],
        where: voucherWhere,
        _count: { _all: true },
      }),
      this.prisma.voucher.count({
        where: { ...voucherWhere, products: { some: {} } },
      }),
      this.prisma.productVariant.count({
        where: {
          deletedAt: null,
          product: { deletedAt: null },
          discount: { deletedAt: null },
        },
      }),
      this.prisma.productVariant.count({
        where: {
          deletedAt: null,
          product: { deletedAt: null },
          discount: { deletedAt: null, ...runningWhere(now) },
        },
      }),
      this.prisma.voucherRedemption.groupBy({
        by: ["status"],
        _count: { _all: true },
        _sum: { discountAmount: true },
      }),
      this.prisma.order.groupBy({
        by: ["orderType"],
        where: { status: "PAID" },
        _count: { _all: true },
        _sum: { discountAmount: true, voucherAmount: true },
      }),
      this.prisma.discount.findMany({
        where: {
          ...discountWhere,
          ...runningWhere(now),
          endsAt: { gt: now, lte: soon },
        },
        orderBy: { endsAt: "asc" },
        take: LIST_TAKE,
        include: {
          translations: true,
          _count: {
            select: { productVariants: { where: { deletedAt: null } } },
          },
        },
      }),
      this.prisma.voucher.findMany({
        where: {
          ...voucherWhere,
          ...runningWhere(now),
          endsAt: { gt: now, lte: soon },
        },
        orderBy: { endsAt: "asc" },
        take: LIST_TAKE,
        include: { translations: true },
      }),
      // Kolom vs kolom (usedCount/usageLimit) tidak bisa difilter Prisma; voucher
      // berkuota yang berjalan jumlahnya kecil, rasio dihitung di sini.
      this.prisma.voucher.findMany({
        where: {
          ...voucherWhere,
          ...runningWhere(now),
          usageLimit: { not: null },
        },
        include: { translations: true },
      }),
      this.prisma.voucherRedemption.groupBy({
        by: ["voucherId"],
        where: { status: VoucherRedemptionStatus.CONSUMED },
        _count: { _all: true },
        _sum: { discountAmount: true },
        orderBy: { _count: { voucherId: "desc" } },
        take: LIST_TAKE,
      }),
    ]);

    const topVouchers = await this.prisma.voucher.findMany({
      where: { id: { in: topRedemptions.map((row) => row.voucherId) } },
      include: { translations: true },
    });
    const voucherById = new Map(topVouchers.map((v) => [v.id, v]));

    const byTarget = (
      rows: { target: DiscountTarget; _count: { _all: number } }[],
    ) =>
      Object.fromEntries(
        TARGETS.map((target) => [
          target,
          rows.find((row) => row.target === target)?._count._all ?? 0,
        ]),
      ) as Record<DiscountTarget, number>;

    const redemptionOf = (status: VoucherRedemptionStatus) => {
      const row = redemptions.find((r) => r.status === status);
      return {
        count: row?._count._all ?? 0,
        amount: row?._sum.discountAmount ?? 0,
      };
    };

    const impactByType = Object.fromEntries(
      Object.values(OrderType).map((orderType) => {
        const row = paidImpact.find((r) => r.orderType === orderType);
        return [
          orderType,
          {
            paidOrders: row?._count._all ?? 0,
            discountAmount: row?._sum.discountAmount ?? 0,
            voucherAmount: row?._sum.voucherAmount ?? 0,
          },
        ];
      }),
    ) as Record<
      OrderType,
      { paidOrders: number; discountAmount: number; voucherAmount: number }
    >;
    const impactTotals = Object.values(impactByType).reduce(
      (sum, row) => ({
        discountAmount: sum.discountAmount + row.discountAmount,
        voucherAmount: sum.voucherAmount + row.voucherAmount,
      }),
      { discountAmount: 0, voucherAmount: 0 },
    );

    const nameOf = (translations: { locale: string; name: string }[]) =>
      pickTranslation(translations)?.name ?? null;

    return {
      discounts: {
        total: sumStates(discountStates),
        byState: discountStates,
        byTarget: byTarget(discountTargets),
        variantsDiscounted,
        variantsRunning,
      },
      vouchers: {
        total: sumStates(voucherStates),
        byState: voucherStates,
        byTarget: byTarget(voucherTargets),
        scoped: scopedVouchers,
        unscoped: sumStates(voucherStates) - scopedVouchers,
      },
      redemptions: {
        reserved: redemptionOf(VoucherRedemptionStatus.RESERVED),
        consumed: redemptionOf(VoucherRedemptionStatus.CONSUMED),
        released: redemptionOf(VoucherRedemptionStatus.RELEASED),
      },
      impact: { ...impactTotals, byType: impactByType },
      endingSoon: {
        days: SOON_DAYS,
        discounts: discountsEnding.map((d) => ({
          id: d.id,
          name: nameOf(d.translations),
          target: d.target,
          type: d.type,
          value: d.value,
          endsAt: d.endsAt,
          variantCount: d._count.productVariants,
        })),
        vouchers: vouchersEnding.map((v) => ({
          id: v.id,
          code: v.code,
          name: nameOf(v.translations),
          target: v.target,
          endsAt: v.endsAt,
          usedCount: v.usedCount,
          usageLimit: v.usageLimit,
        })),
      },
      nearlyExhausted: limitedVouchers
        .filter(
          (v) =>
            v.usageLimit !== null &&
            v.usedCount / v.usageLimit >= NEARLY_EXHAUSTED,
        )
        .sort(
          (a, b) =>
            b.usedCount / (b.usageLimit ?? 1) -
            a.usedCount / (a.usageLimit ?? 1),
        )
        .slice(0, LIST_TAKE)
        .map((v) => ({
          id: v.id,
          code: v.code,
          name: nameOf(v.translations),
          target: v.target,
          usedCount: v.usedCount,
          usageLimit: v.usageLimit as number,
          state: promotionState(v, now),
        })),
      topVouchers: topRedemptions.flatMap((row) => {
        const v = voucherById.get(row.voucherId);
        return v
          ? [
              {
                id: v.id,
                code: v.code,
                name: nameOf(v.translations),
                target: v.target,
                consumed: row._count._all,
                discountAmount: row._sum.discountAmount ?? 0,
              },
            ]
          : [];
      }),
    };
  };

  /** Hitung per keadaan (INACTIVE, SCHEDULED, RUNNING, ENDED) dengan filter yang sama dengan daftar. */
  private countStates = async (
    count: (states: PromotionState[]) => Promise<number>,
  ): Promise<StateCounts> => {
    const values = await Promise.all(
      PROMOTION_STATES.map((state) => count([state])),
    );
    return Object.fromEntries(
      PROMOTION_STATES.map((state, idx) => [state, values[idx]]),
    ) as StateCounts;
  };
}

const sumStates = (counts: StateCounts) =>
  Object.values(counts).reduce((sum, n) => sum + n, 0);
