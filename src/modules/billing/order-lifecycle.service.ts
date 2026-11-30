import { randomBytes } from "crypto";
import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { issueInvoice } from "./invoice-issuer";
import { lockOrder, recordOrderEvent } from "./order-events";
import { consumeVoucher, releaseVoucher } from "./order-voucher";

type Tx = Prisma.TransactionClient;
type LockedOrder = NonNullable<Awaited<ReturnType<typeof lockOrder>>>;

const generateTicketCode = () => {
  const year = new Date().getFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `TN-${year}-${suffix}`;
};

/**
 * Perubahan status Order. Semua method dipanggil di dalam transaksi pemanggil dengan
 * baris Order sudah dikunci (`lockOrder`): Order PAID, Payment CONFIRMED, dan Invoice PAID
 * selalu berubah di transaksi yang sama.
 */
@injectable()
export class OrderLifecycleService {
  /**
   * Order lunas. `payment` kosong untuk Order Rp 0 (mis. diskon 100%). Payment CONFIRMED,
   * Order PAID, voucher CONSUMED, Payment PENDING lain EXPIRED, lalu Invoice terbit PAID.
   */
  settlePaid = async (
    tx: Tx,
    order: LockedOrder,
    payment: { id: number } | null,
    actorUserId?: number | null,
  ) => {
    if (order.status !== "PENDING")
      throw new ApiError("checkout.orderNotOpen", 409);
    const now = new Date();
    if (payment) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "CONFIRMED", paidAt: now },
      });
      await tx.payment.updateMany({
        where: {
          orderId: order.id,
          status: "PENDING",
          id: { not: payment.id },
        },
        data: { status: "EXPIRED" },
      });
    }
    const paid = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "PAID",
        paidAt: now,
      },
      include: { items: { orderBy: { id: "asc" } } },
    });
    await consumeVoucher(tx, order.id);
    const issued = await tx.invoice.findFirst({
      where: { orderId: order.id, status: "ISSUED" },
    });
    if (issued) {
      await tx.invoice.update({
        where: { id: issued.id },
        data: { status: "PAID", paymentId: payment?.id ?? null, paidAt: now },
      });
    } else {
      const inv = await issueInvoice(tx, paid, {
        status: "PAID",
        paymentId: payment?.id ?? null,
        paidAt: now,
      });
      await recordOrderEvent(tx, {
        orderId: order.id,
        type: "INVOICE_ISSUED",
        payload: { invoiceNo: inv.invoiceNo, status: "PAID" },
      });
    }
    await recordOrderEvent(tx, {
      orderId: order.id,
      type: "PAYMENT_CONFIRMED",
      from: "PENDING",
      to: "PAID",
      actorUserId,
      payload: payment ? { paymentId: payment.id } : { zeroTotal: true },
    });

    // Terbitkan Entitlement (E-Ticket / akses digital) & tambah soldCount secara atomik.
    if (paid.createdByUserId) {
      for (const item of paid.items) {
        if (
          (item.itemType === "TICKET" || item.itemType === "DIGITAL_PRODUCT") &&
          item.productId
        ) {
          const existing = await tx.entitlement.findFirst({
            where: { orderItemId: item.id },
            select: { id: true },
          });
          if (!existing) {
            await tx.entitlement.create({
              data: {
                userId: paid.createdByUserId,
                orderItemId: item.id,
                productId: item.productId,
                variantId: item.variantId,
                ticketCode:
                  item.itemType === "TICKET" ? generateTicketCode() : null,
                status: "ACTIVE",
              },
            });
          }
        }
        if (item.variantId) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { soldCount: { increment: item.quantity } },
          });
        }
      }
    }

    return paid;
  };

  /**
   * Tutup Order PENDING (EXPIRED atau CANCELED): Payment PENDING menjadi EXPIRED, Invoice
   * ISSUED menjadi VOID, voucher dilepas dan kuota kembali.
   */
  close = async (
    tx: Tx,
    order: LockedOrder,
    to: "EXPIRED" | "CANCELED",
    actorUserId?: number | null,
  ) => {
    if (order.status !== "PENDING")
      throw new ApiError("checkout.orderNotOpen", 409);
    await tx.order.update({ where: { id: order.id }, data: { status: to } });
    await tx.payment.updateMany({
      where: { orderId: order.id, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    await tx.invoice.updateMany({
      where: { orderId: order.id, status: "ISSUED" },
      data: { status: "VOID" },
    });
    await releaseVoucher(tx, order.id, to);
    await recordOrderEvent(tx, {
      orderId: order.id,
      type: to === "EXPIRED" ? "EXPIRED" : "CANCELED",
      from: "PENDING",
      to,
      actorUserId,
    });
  };

  /**
   * Terbit ulang Invoice: hanya untuk Order PENDING dengan Invoice aktif ISSUED. Yang lama
   * VOID, yang baru ISSUED dengan nomor baru, snapshot terbaru, dan supersedes_invoice_id.
   */
  reissueInvoice = async (tx: Tx, order: LockedOrder, actorUserId: number) => {
    const active = await tx.invoice.findFirst({
      where: { orderId: order.id, status: { in: ["ISSUED", "PAID"] } },
    });
    if (order.status !== "PENDING" || !active || active.status !== "ISSUED")
      throw new ApiError("order.invoiceNotReissuable", 409);
    await tx.invoice.update({
      where: { id: active.id },
      data: { status: "VOID" },
    });
    const inv = await issueInvoice(tx, order, {
      status: "ISSUED",
      supersedesInvoiceId: active.id,
      issuedById: actorUserId,
    });
    await recordOrderEvent(tx, {
      orderId: order.id,
      type: "INVOICE_REISSUED",
      actorUserId,
      payload: { invoiceNo: inv.invoiceNo, supersedes: active.invoiceNo },
    });
    return inv;
  };
}
