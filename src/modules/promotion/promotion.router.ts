import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import {
  CreateDiscountDTO,
  DiscountTargetsDTO,
  UpdateDiscountDTO,
} from "./dto/discount.dto";
import { GetDiscountsDTO } from "./dto/get-discounts.dto";
import { GetVoucherRedemptionsDTO } from "./dto/get-voucher-redemptions.dto";
import { GetVouchersDTO } from "./dto/get-vouchers.dto";
import { CreateVoucherDTO, UpdateVoucherDTO } from "./dto/voucher.dto";
import {
  DiscountController,
  PromotionController,
  VoucherController,
} from "./promotion.controller";

/**
 * Pengelolaan promosi, dipasang di `/discounts` dan `/vouchers`. Semua rute khusus
 * ADMIN dan SUPERADMIN, termasuk memasang diskon ke varian produk
 * (`/discounts/:id/targets`, sama haknya dengan mengubah varian lewat Event/Merch).
 */
@autoInjectable()
export class DiscountRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly discountController: DiscountController,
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
      validateQuery(GetDiscountsDTO),
      this.discountController.getDiscounts,
    );
    this.router.post(
      "/",
      validateBody(CreateDiscountDTO),
      this.discountController.createDiscount,
    );
    this.router.get(
      "/:id",
      validateIdParam(),
      this.discountController.getDiscount,
    );
    this.router.patch(
      "/:id",
      validateIdParam(),
      validateBody(UpdateDiscountDTO),
      this.discountController.updateDiscount,
    );
    this.router.patch(
      "/:id/targets",
      validateIdParam(),
      validateBody(DiscountTargetsDTO),
      this.discountController.updateDiscountTargets,
    );
    this.router.delete(
      "/:id",
      validateIdParam(),
      this.discountController.deleteDiscount,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}

@autoInjectable()
export class VoucherRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly voucherController: VoucherController,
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
      validateQuery(GetVouchersDTO),
      this.voucherController.getVouchers,
    );
    this.router.post(
      "/",
      validateBody(CreateVoucherDTO),
      this.voucherController.createVoucher,
    );
    // Sebelum "/:id" supaya "code" tidak dibaca sebagai id.
    this.router.get("/code/:code", this.voucherController.getVoucherByCode);
    this.router.get(
      "/:id",
      validateIdParam(),
      this.voucherController.getVoucher,
    );
    this.router.get(
      "/:id/redemptions",
      validateIdParam(),
      validateQuery(GetVoucherRedemptionsDTO),
      this.voucherController.getVoucherRedemptions,
    );
    this.router.patch(
      "/:id",
      validateIdParam(),
      validateBody(UpdateVoucherDTO),
      this.voucherController.updateVoucher,
    );
    this.router.delete(
      "/:id",
      validateIdParam(),
      this.voucherController.deleteVoucher,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}

/** Ringkasan modul Promosi untuk dashboard, dipasang di `/promotions` (ADMIN, SUPERADMIN). */
@autoInjectable()
export class PromotionRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly promotionController: PromotionController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);
    this.router.use(auth, staff);

    this.router.get("/overview", this.promotionController.getOverview);
  };

  getRouter(): Router {
    return this.router;
  }
}
