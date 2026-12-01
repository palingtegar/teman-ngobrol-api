import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { ArticleController } from "./article.controller";
import { CreateArticleDTO, UpdateArticleDTO } from "./dto/article.dto";
import { GetAdminArticlesDTO, GetArticlesDTO } from "./dto/get-articles.dto";

/**
 * Artikel, dipasang di `/articles`. Daftar & baca publik (type ARTICLE yang
 * terbit); pengelolaan khusus ADMIN, SUPERADMIN. Artikel type CAMPUS dibaca
 * lewat `/campuses/:slug`.
 */
@autoInjectable()
export class ArticleRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly articleController: ArticleController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);

    // Publik
    this.router.get(
      "/",
      validateQuery(GetArticlesDTO),
      this.articleController.getArticles,
    );

    // Admin (didaftarkan sebelum `/:slug`)
    this.router.get(
      "/admin",
      auth,
      staff,
      validateQuery(GetAdminArticlesDTO),
      this.articleController.getAdminArticles,
    );
    this.router.get(
      "/admin/:id",
      auth,
      staff,
      validateIdParam(),
      this.articleController.getAdminArticle,
    );
    this.router.post(
      "/",
      auth,
      staff,
      validateBody(CreateArticleDTO),
      this.articleController.createArticle,
    );
    this.router.patch(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      validateBody(UpdateArticleDTO),
      this.articleController.updateArticle,
    );
    this.router.delete(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      this.articleController.deleteArticle,
    );

    // Publik: baca artikel
    this.router.get("/:slug", this.articleController.getArticleBySlug);
  };

  getRouter(): Router {
    return this.router;
  }
}
