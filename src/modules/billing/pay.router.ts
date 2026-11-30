import { Router } from "express";
import rateLimit from "express-rate-limit";
import { autoInjectable } from "tsyringe";
import { t } from "../../i18n";
import { PayController } from "./pay.controller";

// Tanpa login, jadi dibatasi per IP (dimatikan di test): membaca 120 per 10 menit, memulai
// pembayaran 30 per 10 menit. Web tidak lagi polling; status dicek manual lewat tombol.
const limiter = (max: number) =>
  rateLimit({
    windowMs: 10 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === "test",
    message: () => ({
      code: "errors.tooManyRequests",
      message: t("errors.tooManyRequests"),
    }),
  });
const readLimiter = limiter(120);
const writeLimiter = limiter(30);

/**
 * Halaman bayar pesanan buatan admin, dipasang di `/pay`. Tanpa login: `publicId` Order
 * (UUID) adalah kunci tautan. Tidak pernah memuat kode klaim.
 */
@autoInjectable()
export class PayRouter {
  private readonly router: Router = Router();

  constructor(private readonly payController: PayController) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    this.router.get("/:publicId", readLimiter, this.payController.getPayOrder);
    this.router.post(
      "/:publicId/pay",
      writeLimiter,
      this.payController.startPayOrder,
    );
    // Hanya dev: pengganti webhook DOKU.
    this.router.post(
      "/:publicId/mock-pay",
      writeLimiter,
      this.payController.mockPayOrder,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
