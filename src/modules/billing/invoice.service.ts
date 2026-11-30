import { injectable } from "tsyringe";
import { Role } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { PrismaService } from "../prisma/prisma.service";
import type { InvoicePdfData } from "./invoice-pdf";

/** Format nomor Invoice (INV-TAHUN-urut 6 digit); selain ini 404 tanpa menyentuh DB. */
export const INVOICE_NO_RE = /^INV-\d{4}-\d{6}$/;

type Line = {
  name?: string;
  intervalMonths?: number | null;
  quantity?: number;
  unitPrice?: number;
  discountAmount?: number;
  lineTotal?: number;
  periodStart?: string | null;
  periodEnd?: string | null;
};

/** Invoice untuk diunduh sebagai PDF: pembeli, OWNER merchant pemiliknya, dan staf platform. */
@injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  forPdf = async (
    user: { id: number; role: Role },
    invoiceNo: string,
  ): Promise<InvoicePdfData> => {
    if (!INVOICE_NO_RE.test(invoiceNo))
      throw new ApiError("order.invoiceNotFound", 404);
    const staff = user.role === Role.ADMIN || user.role === Role.SUPERADMIN;
    const inv = await this.prisma.invoice.findFirst({
      where: {
        invoiceNo,
        // Orang lain mendapat 404, bukan 403, supaya nomor Invoice tidak bisa ditebak.
        ...(!staff && {
          order: { createdByUserId: user.id },
        }),
      },
      include: {
        order: {
          select: {
            orderNo: true,
            payments: {
              orderBy: { id: "desc" },
              select: { method: true, status: true },
            },
          },
        },
      },
    });
    if (!inv) throw new ApiError("order.invoiceNotFound", 404);
    const date = (v?: string | null) => (v ? new Date(v) : null);
    const lines = (Array.isArray(inv.lines) ? inv.lines : []) as Line[];
    return {
      invoiceNo: inv.invoiceNo,
      status: inv.status,
      subtotal: inv.subtotal,
      discountAmount: inv.discountAmount,
      voucherAmount: inv.voucherAmount,
      taxAmount: inv.taxAmount,
      total: inv.total,
      seller: {
        name: inv.sellerName,
        address: inv.sellerAddress,
        taxId: inv.sellerTaxId,
      },
      buyer: {
        name: inv.buyerName,
        email: inv.buyerEmail,
        phone: inv.buyerPhone,
        taxId: inv.buyerTaxId,
      },
      issuedAt: inv.issuedAt,
      dueAt: inv.dueAt,
      paidAt: inv.paidAt,
      order: { orderNo: inv.order.orderNo },
      payments: inv.order.payments,
      lines: lines.map((l) => ({
        name: l.name ?? "-",
        intervalMonths: l.intervalMonths ?? null,
        quantity: l.quantity ?? 1,
        unitPrice: l.unitPrice ?? 0,
        discountAmount: l.discountAmount ?? 0,
        lineTotal: l.lineTotal ?? 0,
        periodStart: date(l.periodStart),
        periodEnd: date(l.periodEnd),
      })),
    };
  };
}
