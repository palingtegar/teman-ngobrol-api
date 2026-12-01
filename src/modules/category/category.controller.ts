import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { CategoryService } from "./category.service";
import { CreateCategoryDTO, UpdateCategoryDTO } from "./dto/category.dto";
import { GetAdminCategoriesDTO } from "./dto/get-categories.dto";

@injectable()
export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}

  getAdminCategories = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.categoryService.getAdminCategories(
      req.validatedQuery as GetAdminCategoriesDTO,
    );
    res.status(200).send(result);
  });

  getAdminCategory = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.categoryService.getAdminCategory(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });

  createCategory = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.categoryService.createCategory(
      req.body as CreateCategoryDTO,
    );
    res.status(201).send(result);
  });

  updateCategory = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.categoryService.updateCategory(
      Number(req.params.id),
      req.body as UpdateCategoryDTO,
    );
    res.status(200).send(result);
  });

  deleteCategory = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.categoryService.deleteCategory(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });
}
