import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { GetProductsDTO } from "./dto/get-products.dto";
import { ProductService } from "./product.service";

@injectable()
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  getProducts = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.productService.getProducts(
      req.validatedQuery as GetProductsDTO,
    );
    res.status(200).send(result);
  });
}
