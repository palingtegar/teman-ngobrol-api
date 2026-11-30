import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";

type Tx = Prisma.TransactionClient;

/** Kunci baris voucher supaya cek batas pakai dan penambahan used_count atomik. */
export const lockVoucher = async (tx: Tx, code: string) => {
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM vouchers WHERE code = ${code.trim().toUpperCase()}
    AND deleted_at IS NULL FOR UPDATE`;
  if (!rows.length) throw new ApiError("checkout.voucherNotFound", 404);
  return rows[0].id;
};

/** Tahan kuota voucher untuk satu Order (RESERVED, used_count naik). */
export const reserveVoucher = async (
  tx: Tx,
  p: {
    voucherId: number;
    userId: number;
    orderId: number;
    amount: number;
    consumed?: boolean;
  },
) => {
  await tx.voucherRedemption.create({
    data: {
      voucherId: p.voucherId,
      userId: p.userId,
      orderId: p.orderId,
      discountAmount: p.amount,
      ...(p.consumed && { status: "CONSUMED" as const }),
    },
  });
  await tx.voucher.update({
    where: { id: p.voucherId },
    data: { usedCount: { increment: 1 } },
  });
};

/** RESERVED menjadi CONSUMED saat Order PAID. Idempoten. */
export const consumeVoucher = (tx: Tx, orderId: number) =>
  tx.voucherRedemption.updateMany({
    where: { orderId, status: "RESERVED" },
    data: { status: "CONSUMED" },
  });

/**
 * Lepas voucher RESERVED dan kembalikan kuota (EXPIRED, CANCELED, DETACHED). Tidak
 * berefek bila sudah CONSUMED atau RELEASED. Idempoten.
 */
export const releaseVoucher = async (
  tx: Tx,
  orderId: number,
  reason: "EXPIRED" | "CANCELED" | "DETACHED",
) => {
  const r = await tx.voucherRedemption.findUnique({ where: { orderId } });
  if (!r || r.status !== "RESERVED") return false;
  await tx.voucherRedemption.update({
    where: { id: r.id },
    data: { status: "RELEASED", releaseReason: reason },
  });
  await tx.voucher.update({
    where: { id: r.voucherId },
    data: { usedCount: { decrement: 1 } },
  });
  return true;
};
