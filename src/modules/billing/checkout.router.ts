import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { CheckoutController } from "./checkout.controller";
import { VoucherCodeDTO } from "./dto/checkout.dto";
import { GetMyOrdersDTO } from "./dto/get-my-orders.dto";
import { PreviewVoucherDTO } from "./dto/preview-voucher.dto";

/**
 * Checkout & Pesanan Saya, dipasang di `/checkout`. Semua rute butuh login; tagihan hanya
 * bisa diakses pembuatnya.
 */
@autoInjectable()
export class CheckoutRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly checkoutController: CheckoutController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    this.router.use(this.jwtMiddleware.verifyToken(env().JWT_SECRET));

    // Daftar pesanan milik pengguna (halaman Pesanan); sebelum "/:publicId".
    this.router.get(
      "/mine",
      validateQuery(GetMyOrdersDTO),
      this.checkoutController.getMyOrders,
    );
    this.router.get("/mine/:publicId", this.checkoutController.getMyOrder);
    // Statis sebelum "/:publicId".
    this.router.post(
      "/voucher-preview",
      validateBody(PreviewVoucherDTO),
      this.checkoutController.previewVoucher,
    );
    this.router.get("/:publicId", this.checkoutController.getCheckoutOrder);
    this.router.put(
      "/:publicId/voucher",
      validateBody(VoucherCodeDTO),
      this.checkoutController.attachVoucher,
    );
    this.router.delete(
      "/:publicId/voucher",
      this.checkoutController.detachVoucher,
    );
    this.router.post("/:publicId/pay", this.checkoutController.startPayment);
    this.router.post("/:publicId/mock-pay", this.checkoutController.mockPay);
  };

  getRouter(): Router {
    return this.router;
  }
}
