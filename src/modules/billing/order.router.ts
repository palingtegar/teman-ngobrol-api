import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { GetOrdersDTO } from "./dto/get-orders.dto";
import { OrderController } from "./order.controller";

/**
 * Dashboard Pesanan, dipasang di `/orders`. Khusus ADMIN dan SUPERADMIN. Pembeli memakai
 * `/checkout`, bukan rute ini.
 */
@autoInjectable()
export class OrderRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly orderController: OrderController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);
    this.router.use(auth, staff);

    this.router.get(
      "/",
      validateQuery(GetOrdersDTO),
      this.orderController.getOrders,
    );
    // Statis sebelum "/:id".
    this.router.get("/stats", this.orderController.getOrderStats);
    // Dua segmen, jadi tidak bentrok dengan "/:id".
    this.router.get(
      "/by-public/:publicId",
      this.orderController.getOrderByPublicId,
    );
    this.router.get("/:id", validateIdParam(), this.orderController.getOrder);
    this.router.post(
      "/:id/invoices",
      validateIdParam(),
      this.orderController.reissueInvoice,
    );
    this.router.post(
      "/:id/cancel",
      validateIdParam(),
      this.orderController.cancelOrder,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
