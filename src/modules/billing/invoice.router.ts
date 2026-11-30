import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { InvoiceController } from "./invoice.controller";

/**
 * Invoice, dipasang di `/invoices`. Semua rute butuh login. PDF dapat diunduh pembeli, OWNER
 * merchant pemilik pesanan, dan staf platform; selain itu 404.
 */
@autoInjectable()
export class InvoiceRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly invoiceController: InvoiceController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    this.router.use(this.jwtMiddleware.verifyToken(env().JWT_SECRET));
    this.router.get("/:invoiceNo/pdf", this.invoiceController.getInvoicePdf);
  };

  getRouter(): Router {
    return this.router;
  }
}
