import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { ProductType } from "../../../generated/prisma/client";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateCategoryDTO {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  readonly name!: string;

  @IsString()
  @MaxLength(120)
  @Matches(SLUG_PATTERN)
  readonly slug!: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly description?: string | null;

  /** null = berlaku untuk semua jenis produk. */
  @OptionalNullable()
  @IsEnum(ProductType)
  readonly productType?: ProductType | null;

  /** Induk (kategori level atas); null = kategori induk. */
  @OptionalNullable()
  @IsInt()
  @Min(1)
  readonly parentId?: number | null;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(9999)
  readonly order?: number;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class UpdateCategoryDTO {
  @OptionalNotNull()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  readonly name?: string;

  @OptionalNotNull()
  @IsString()
  @MaxLength(120)
  @Matches(SLUG_PATTERN)
  readonly slug?: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly description?: string | null;

  @OptionalNullable()
  @IsEnum(ProductType)
  readonly productType?: ProductType | null;

  @OptionalNullable()
  @IsInt()
  @Min(1)
  readonly parentId?: number | null;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(9999)
  readonly order?: number;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;
}
