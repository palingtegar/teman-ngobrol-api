import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { CheckoutMerchandiseDTO } from "./dto/checkout-merchandise.dto";
import { CreateMerchandiseDTO } from "./dto/create-merchandise.dto";
import {
  GetAdminMerchandiseDTO,
  GetMerchandiseDTO,
} from "./dto/get-merchandise.dto";
import { UpdateMerchandiseDTO } from "./dto/update-merchandise.dto";
import { MerchandiseController } from "./merchandise.controller";

/**
 * Katalog Merchandise & checkout, dipasang di `/merchandise`.
 * - Publik: daftar, stats, featured, kategori, & detail produk `PUBLISHED`.
 * - Login: checkout keranjang (`/checkout`).
 * - Admin/Superadmin: kelola semua merchandise (`/admin`, `/admin/stats`, `/admin/:id`, POST/PATCH/DELETE).
 */
@autoInjectable()
export class MerchandiseRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly merchandiseController: MerchandiseController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);

    // ── Publik (rute statis sebelum /:slug) ────────────────────────────────
    this.router.get(
      "/",
      validateQuery(GetMerchandiseDTO),
      this.merchandiseController.getMerchandise,
    );
    this.router.get("/stats", this.merchandiseController.getMerchandiseStats);
    this.router.get(
      "/featured",
      this.merchandiseController.getFeaturedMerchandise,
    );
    this.router.get(
      "/categories",
      this.merchandiseController.getMerchandiseCategories,
    );

    // ── Pengguna login ─────────────────────────────────────────────────────
    this.router.post(
      "/checkout",
      auth,
      validateBody(CheckoutMerchandiseDTO),
      this.merchandiseController.checkoutMerchandise,
    );

    // ── Admin ──────────────────────────────────────────────────────────────
    this.router.get(
      "/admin",
      auth,
      staff,
      validateQuery(GetAdminMerchandiseDTO),
      this.merchandiseController.getAdminMerchandise,
    );
    this.router.get(
      "/admin/stats",
      auth,
      staff,
      this.merchandiseController.getAdminMerchandiseStats,
    );
    this.router.get(
      "/admin/:id",
      auth,
      staff,
      validateIdParam(),
      this.merchandiseController.getAdminMerchandiseItem,
    );
    this.router.post(
      "/",
      auth,
      staff,
      validateBody(CreateMerchandiseDTO),
      this.merchandiseController.createMerchandise,
    );
    this.router.patch(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      validateBody(UpdateMerchandiseDTO),
      this.merchandiseController.updateMerchandise,
    );
    this.router.delete(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      this.merchandiseController.deleteMerchandise,
    );

    // ── Detail publik (paling akhir agar tidak menangkap rute statis) ──────
    this.router.get("/:slug", this.merchandiseController.getMerchandiseItem);
  };

  getRouter(): Router {
    return this.router;
  }
}
