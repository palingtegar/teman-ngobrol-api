import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { CampusController } from "./campus.controller";
import { CreateCampusDTO, UpdateCampusDTO } from "./dto/campus.dto";
import {
  GetAdminCampusesDTO,
  GetCampusShowcaseDTO,
} from "./dto/get-campuses.dto";

/**
 * Kampus, dipasang di `/campuses`. Showcase & halaman kampus publik;
 * master data khusus ADMIN, SUPERADMIN.
 */
@autoInjectable()
export class CampusRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly campusController: CampusController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);

    // Publik
    this.router.get(
      "/showcase",
      validateQuery(GetCampusShowcaseDTO),
      this.campusController.getCampusShowcase,
    );

    // Admin (didaftarkan sebelum `/:slug`)
    this.router.get(
      "/admin",
      auth,
      staff,
      validateQuery(GetAdminCampusesDTO),
      this.campusController.getAdminCampuses,
    );
    this.router.get(
      "/admin/:id",
      auth,
      staff,
      validateIdParam(),
      this.campusController.getAdminCampus,
    );
    this.router.post(
      "/",
      auth,
      staff,
      validateBody(CreateCampusDTO),
      this.campusController.createCampus,
    );
    this.router.patch(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      validateBody(UpdateCampusDTO),
      this.campusController.updateCampus,
    );
    this.router.delete(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      this.campusController.deleteCampus,
    );

    // Publik: halaman kampus
    this.router.get("/:slug", this.campusController.getCampusBySlug);
  };

  getRouter(): Router {
    return this.router;
  }
}
