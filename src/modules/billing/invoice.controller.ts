import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { invoicePdfFilename, renderInvoicePdf } from "./invoice-pdf";
import { InvoiceService } from "./invoice.service";

@injectable()
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  /** PDF Invoice. Bahasa dokumen mengikuti Accept-Language (id atau en). */
  getInvoicePdf = asyncHandler(async (req: Request, res: Response) => {
    const user = requireAuthUser(req);
    const invoice = await this.invoiceService.forPdf(
      user,
      String(req.params.invoiceNo),
    );
    const pdf = await renderInvoicePdf(
      invoice,
      req.locale === "en" ? "en" : "id",
    );
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoicePdfFilename(invoice.invoiceNo)}"`,
        "Content-Length": String(pdf.length),
        // Status (LUNAS atau BELUM LUNAS) berubah: jangan di-cache.
        "Cache-Control": "no-store",
      })
      .status(200)
      .send(pdf);
  });
}
