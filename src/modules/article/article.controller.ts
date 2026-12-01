import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { ArticleService } from "./article.service";
import { CreateArticleDTO, UpdateArticleDTO } from "./dto/article.dto";
import { GetAdminArticlesDTO, GetArticlesDTO } from "./dto/get-articles.dto";

@injectable()
export class ArticleController {
  constructor(private readonly articleService: ArticleService) {}

  getArticles = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.articleService.getArticles(
      req.validatedQuery as GetArticlesDTO,
    );
    res.status(200).send(result);
  });

  getArticleBySlug = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.articleService.getArticleBySlug(
      String(req.params.slug),
    );
    res.status(200).send(result);
  });

  getAdminArticles = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.articleService.getAdminArticles(
      req.validatedQuery as GetAdminArticlesDTO,
    );
    res.status(200).send(result);
  });

  getAdminArticle = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.articleService.getAdminArticle(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });

  createArticle = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.articleService.createArticle(
      req.body as CreateArticleDTO,
      userId,
    );
    res.status(201).send(result);
  });

  updateArticle = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.articleService.updateArticle(
      Number(req.params.id),
      req.body as UpdateArticleDTO,
    );
    res.status(200).send(result);
  });

  deleteArticle = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.articleService.deleteArticle(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });
}
