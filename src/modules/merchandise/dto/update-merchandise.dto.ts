import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from "class-validator";
import { ProductStatus } from "../../../generated/prisma/client";

export class UpdateMerchandiseDTO {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly title?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly categoryIds?: number[];

  @IsOptional()
  @IsBoolean()
  readonly isFeatured?: boolean;

  @IsOptional()
  @IsEnum(ProductStatus)
  readonly status?: ProductStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly summary?: string | null;

  @IsOptional()
  @IsString()
  readonly description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly thumbnailUrl?: string | null;
}
