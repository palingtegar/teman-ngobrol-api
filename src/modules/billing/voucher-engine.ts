import { OrderType, Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { pickTranslation } from "../../utils/translations";
import { discountAmount } from "../promotion/promotion-rules";
import { promotionState } from "../promotion/promotion-state";
import { recordOrderEvent } from "./order-events";
import { lockVoucher, reserveVoucher } from "./order-voucher";

type Db = Prisma.TransactionClient;

/** Ringkasan pesanan (atau calon pesanan) yang dinilai voucher. */
export interface VoucherDraft {
  orderType: OrderType;
  subtotal: number;
  discountAmount: number;
  items: { productId: number | null; discountId: number | null }[];
}

/** Total akhir pesanan: subtotal − diskon − voucher + ongkir + pajak, minimal 0. */
export const orderTotal = (
  o: {
    subtotal: number;
    discountAmount: number;
    shippingAmount: number;
    taxAmount: number;
  },
  voucherAmount = 0,
) =>
  Math.max(
    0,
    o.subtotal -
      o.discountAmount -
      voucherAmount +
      o.shippingAmount +
      o.taxAmount,
  );

/**
 * Nilai satu kode voucher terhadap pesanan: aktif, jenis cocok, produk masuk
 * batasan (bila ada), minimal belanja, aturan gabung diskon, kuota, dan batas
 * per akun. Potongan dihitung dari subtotal setelah diskon (ongkir tidak ikut).
 */
export const evaluateVoucher = async (
  db: Db,
  p: { userId: number; code: string; draft: VoucherDraft; now: Date },
) => {
  const { draft } = p;
  const v = await db.voucher.findFirst({
    where: { code: p.code.trim().toUpperCase(), deletedAt: null },
    include: {
      translations: true,
      products: { select: { productId: true } },
    },
  });
  if (!v) throw new ApiError("checkout.voucherNotFound", 404);
  if (promotionState(v, p.now) !== "RUNNING")
    throw new ApiError("checkout.voucherNotActive", 400);
  if (v.target !== draft.orderType)
    throw new ApiError("checkout.voucherWrongType", 400);
  if (v.products.length > 0) {
    const scope = new Set(v.products.map((row) => row.productId));
    const outside = draft.items.some(
      (item) => item.productId === null || !scope.has(item.productId),
    );
    if (outside) throw new ApiError("checkout.voucherNotForProduct", 400);
  }

  const base = draft.subtotal - draft.discountAmount;
  // Total sudah Rp 0 (mis. diskon 100%): tidak ada yang bisa dipotong, jangan
  // menghabiskan jatah voucher.
  if (base <= 0) throw new ApiError("checkout.voucherNothingToDiscount", 400);
  if (v.minSubtotal != null && base < v.minSubtotal)
    throw new ApiError("checkout.voucherMinSubtotal", 400, {
      min: v.minSubtotal,
    });
  const hasDiscount = draft.items.some((item) => item.discountId !== null);
  if (hasDiscount && !v.stackWithDiscount)
    throw new ApiError("checkout.voucherNoStack", 400);
  if (v.usageLimit != null && v.usedCount >= v.usageLimit)
    throw new ApiError("checkout.voucherExhausted", 400);

  const mine = await db.voucherRedemption.count({
    where: {
      voucherId: v.id,
      userId: p.userId,
      status: { in: ["RESERVED", "CONSUMED"] },
    },
  });
  if (mine >= v.perUserLimit)
    throw new ApiError("checkout.voucherUserLimit", 400);

  return {
    id: v.id,
    code: v.code,
    name: pickTranslation(v.translations)?.name ?? null,
    amount: discountAmount(base, v),
  };
};

/**
 * Pasang voucher ke Order PENDING di dalam transaksi pemanggil: kunci voucher,
 * nilai ulang, tahan kuota, hitung ulang total, dan catat VOUCHER_ATTACHED.
 * Dipakai lampiran setelah order (checkout) dan saat order dibuat (register/checkout).
 */
export const applyVoucherToOrder = async (
  tx: Db,
  p: { orderId: number; userId: number; code: string; now?: Date },
) => {
  await lockVoucher(tx, p.code);
  const order = await tx.order.findUniqueOrThrow({
    where: { id: p.orderId },
    include: {
      items: { select: { productId: true, discountId: true } },
    },
  });
  const voucher = await evaluateVoucher(tx, {
    userId: p.userId,
    code: p.code,
    now: p.now ?? new Date(),
    draft: {
      orderType: order.orderType,
      subtotal: order.subtotal,
      discountAmount: order.discountAmount,
      items: order.items,
    },
  });
  await reserveVoucher(tx, {
    voucherId: voucher.id,
    userId: p.userId,
    orderId: order.id,
    amount: voucher.amount,
  });
  const updated = await tx.order.update({
    where: { id: order.id },
    data: {
      voucherId: voucher.id,
      voucherAmount: voucher.amount,
      total: orderTotal(order, voucher.amount),
    },
    include: { items: { orderBy: { id: "asc" } } },
  });
  await recordOrderEvent(tx, {
    orderId: order.id,
    type: "VOUCHER_ATTACHED",
    actorUserId: p.userId,
    payload: { code: voucher.code, amount: voucher.amount },
  });
  return updated;
};
