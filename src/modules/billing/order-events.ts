import { Prisma } from "../../generated/prisma/client";

type Tx = Prisma.TransactionClient;

export type OrderEventType =
  | "ORDER_CREATED"
  | "VOUCHER_ATTACHED"
  | "VOUCHER_DETACHED"
  | "PAYMENT_STARTED"
  | "PAYMENT_CONFIRMED"
  | "INVOICE_ISSUED"
  | "INVOICE_REISSUED"
  | "CLAIMED"
  | "SUBSCRIPTION_RENEWED"
  | "SUBSCRIPTION_UPGRADED"
  | "CANCELED"
  | "EXPIRED";

/** Jejak audit Order. Hanya ditambah (trigger database menolak ubah dan hapus). */
export const recordOrderEvent = (
  tx: Tx,
  e: {
    orderId: number;
    type: OrderEventType;
    from?: string | null;
    to?: string | null;
    actorUserId?: number | null;
    payload?: Prisma.InputJsonValue;
  },
) =>
  tx.orderEvent.create({
    data: {
      orderId: e.orderId,
      eventType: e.type,
      fromStatus: e.from ?? null,
      toStatus: e.to ?? null,
      actorUserId: e.actorUserId ?? null,
      payload: e.payload,
    },
  });

/** Kunci baris Order (FOR UPDATE) lalu baca. Semua perubahan status lewat sini. */
export const lockOrder = async (
  tx: Tx,
  where: { id: number } | { publicId: string } | { claimCode: string },
) => {
  const rows =
    "id" in where
      ? await tx.$queryRaw<
          { id: number }[]
        >`SELECT id FROM orders WHERE id = ${where.id} FOR UPDATE`
      : "claimCode" in where
        ? await tx.$queryRaw<
            { id: number }[]
          >`SELECT id FROM orders WHERE claim_code = ${where.claimCode} FOR UPDATE`
        : await tx.$queryRaw<
            { id: number }[]
          >`SELECT id FROM orders WHERE public_id = ${where.publicId} FOR UPDATE`;
  if (!rows.length) return null;
  return tx.order.findUniqueOrThrow({
    where: { id: rows[0].id },
    include: { items: { orderBy: { id: "asc" } } },
  });
};
