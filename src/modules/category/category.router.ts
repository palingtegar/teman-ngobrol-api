import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { CategoryController } from "./category.controller";
import { CreateCategoryDTO, UpdateCategoryDTO } from "./dto/category.dto";
import { GetAdminCategoriesDTO } from "./dto/get-categories.dto";

/**
 * Master data kategori produk, dipasang di `/categories` (ADMIN, SUPERADMIN).
 * Katalog publik tetap memakai `/events/categories` & `/merchandise/categories`.
 */
@autoInjectable()
export class CategoryRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly categoryController: CategoryController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);
    this.router.use(auth, staff);

    this.router.get(
      "/admin",
      validateQuery(GetAdminCategoriesDTO),
      this.categoryController.getAdminCategories,
    );
    this.router.get(
      "/admin/:id",
      validateIdParam(),
      this.categoryController.getAdminCategory,
    );
    this.router.post(
      "/",
      validateBody(CreateCategoryDTO),
      this.categoryController.createCategory,
    );
    this.router.patch(
      "/:id",
      validateIdParam(),
      validateBody(UpdateCategoryDTO),
      this.categoryController.updateCategory,
    );
    this.router.delete(
      "/:id",
      validateIdParam(),
      this.categoryController.deleteCategory,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
