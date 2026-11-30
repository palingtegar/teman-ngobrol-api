import { Role } from "../../generated/prisma/client";
import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { GetUsersDTO } from "./dto/get-users.dto";
import { LoginHistoryQueryDTO } from "./dto/login-history.dto";
import { UpdateProfileDTO } from "./dto/update-profile.dto";
import { UpdateUserAdminDTO } from "./dto/update-user-admin.dto";
import { UserController } from "./user.controller";

@autoInjectable()
export class UserRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly userController: UserController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    // Modul Users khusus SUPERADMIN (admin merchant tidak mengelola pengguna).
    const admin = requireRole(Role.SUPERADMIN);

    // ── Profil sendiri ─────────────────────────────────────────────────────
    // Didaftarkan sebelum /:id agar tidak di-capture sebagai param
    this.router.get("/me", auth, this.userController.getMe);
    this.router.patch(
      "/me",
      auth,
      validateBody(UpdateProfileDTO),
      this.userController.updateMe,
    );
    this.router.get(
      "/me/login-history",
      auth,
      validateQuery(LoginHistoryQueryDTO),
      this.userController.getLoginHistory,
    );

    // ── Admin ──────────────────────────────────────────────────────────────
    this.router.get("/stats", auth, admin, this.userController.getUserStats);
    this.router.get(
      "/",
      auth,
      admin,
      validateQuery(GetUsersDTO),
      this.userController.getUsers,
    );
    this.router.get(
      "/:id",
      auth,
      admin,
      validateIdParam(),
      this.userController.getUserById,
    );
    this.router.get(
      "/:id/login-history",
      auth,
      admin,
      validateIdParam(),
      validateQuery(LoginHistoryQueryDTO),
      this.userController.getUserLoginHistory,
    );
    this.router.patch(
      "/:id",
      auth,
      admin,
      validateIdParam(),
      validateBody(UpdateUserAdminDTO),
      this.userController.updateUser,
    );
    this.router.delete(
      "/:id",
      auth,
      admin,
      validateIdParam(),
      this.userController.deleteUser,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
