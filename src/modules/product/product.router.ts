import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { GetProductsDTO } from "./dto/get-products.dto";
import { ProductController } from "./product.controller";

/**
 * Produk lintas jenis untuk admin, dipasang di `/products`. Dipakai pemilih
 * produk/varian di dashboard promosi (pasang diskon, batasan voucher).
 */
@autoInjectable()
export class ProductRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly productController: ProductController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);

    this.router.get(
      "/admin",
      auth,
      staff,
      validateQuery(GetProductsDTO),
      this.productController.getProducts,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
