import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { ProductStatus } from "../../../generated/prisma/client";

export class MerchVariantInputDTO {
  @IsString()
  @MaxLength(120)
  readonly name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly sku?: string;

  @IsInt()
  @Min(0)
  readonly price!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly discountId?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  readonly stock?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly weightGram?: number | null;

  @IsOptional()
  @IsBoolean()
  readonly isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  readonly order?: number;
}

export class CreateMerchandiseDTO {
  @IsString()
  @MaxLength(160)
  readonly slug!: string;

  @IsString()
  @MaxLength(200)
  readonly title!: string;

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
  readonly summary?: string;

  @IsOptional()
  @IsString()
  readonly description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly thumbnailUrl?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MerchVariantInputDTO)
  readonly variants!: MerchVariantInputDTO[];
}
