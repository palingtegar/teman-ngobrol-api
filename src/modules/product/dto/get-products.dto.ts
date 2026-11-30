import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { ProductType } from "../../../generated/prisma/client";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const PRODUCT_SORTABLE_FIELDS = ["createdAt", "title"] as const;

/** Daftar produk + varian untuk pemilih produk di dashboard promosi. */
export class GetProductsDTO extends PageQueryParams {
  @IsEnum(ProductType)
  readonly type!: ProductType;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsIn(PRODUCT_SORTABLE_FIELDS)
  readonly sortBy: (typeof PRODUCT_SORTABLE_FIELDS)[number] = "createdAt";
}
