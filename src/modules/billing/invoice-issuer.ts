import { InvoiceStatus, Prisma } from "../../generated/prisma/client";
import { SELLER } from "./billing-constants";
import { nextNumber } from "./number-sequence";

type Tx = Prisma.TransactionClient;

type OrderWithItems = Prisma.OrderGetPayload<{ include: { items: true } }>;

/** Baris item yang disalin ke Invoice (snapshot; tanpa tabel InvoiceItem). */
export const invoiceLines = (items: OrderWithItems["items"]) =>
  items.map((i) => ({
    name: i.itemName,
    itemType: i.itemType,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    discountAmount: i.discountAmount,
    lineTotal: i.lineTotal,
  }));

/**
 * Terbitkan Invoice dari Order: salinan penjual, pemesan, baris item, dan nominal.
 * Checkout (INITIAL, UPGRADE_PRORATA) terbit saat Order PAID langsung PAID; RENEWAL
 * terbit ISSUED saat Order dibuat. Order Rp 0 tetap terbit (Invoice Rp 0).
 */
export const issueInvoice = async (
  tx: Tx,
  order: OrderWithItems,
  p: {
    status: InvoiceStatus;
    paymentId?: number | null;
    paidAt?: Date | null;
    issuedById?: number | null;
    supersedesInvoiceId?: number | null;
  },
) =>
  tx.invoice.create({
    data: {
      orderId: order.id,
      invoiceNo: await nextNumber(tx, "INV"),
      status: p.status,
      paymentId: p.paymentId ?? null,
      supersedesInvoiceId: p.supersedesInvoiceId ?? null,
      buyerName: order.buyerName,
      buyerEmail: order.buyerEmail,
      buyerPhone: order.buyerPhone,
      sellerName: SELLER.name,
      sellerAddress: SELLER.address,
      sellerTaxId: SELLER.taxId,
      lines: invoiceLines(order.items),
      subtotal: order.subtotal,
      discountAmount: order.discountAmount,
      voucherAmount: order.voucherAmount,
      taxAmount: order.taxAmount,
      total: order.total,
      currency: order.currency,
      dueAt: order.dueAt,
      paidAt: p.status === "PAID" ? (p.paidAt ?? new Date()) : null,
      issuedById: p.issuedById ?? null,
    },
  });
