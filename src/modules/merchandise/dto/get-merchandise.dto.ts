import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { ProductStatus } from "../../../generated/prisma/client";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const MERCH_SORTABLE_FIELDS = [
  "createdAt",
  "updatedAt",
  "title",
] as const;
export type MerchSortableField = (typeof MERCH_SORTABLE_FIELDS)[number];

export class GetMerchandiseDTO extends PageQueryParams {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsIn(MERCH_SORTABLE_FIELDS)
  readonly sortBy: MerchSortableField = "createdAt";
}

export class GetAdminMerchandiseDTO extends GetMerchandiseDTO {
  @IsOptional()
  @IsEnum(ProductStatus)
  readonly productStatus?: ProductStatus;
}
