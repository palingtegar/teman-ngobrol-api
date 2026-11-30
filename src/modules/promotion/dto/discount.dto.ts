import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { DiscountTarget, DiscountType } from "../../../generated/prisma/client";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";
import { NameTranslationDTO } from "../../../utils/translation.dto";

export const MAX_INT4 = 2_147_483_647;

export class CreateDiscountDTO {
  // Jenis sasaran; bawaan PLAN. Tidak bisa diubah setelah dibuat.
  @OptionalNotNull()
  @IsEnum(DiscountTarget)
  readonly target?: DiscountTarget;

  @IsEnum(DiscountType)
  readonly type!: DiscountType;

  // PERCENT: 1..100. FIXED: Rupiah per unit. Rentang persen diperiksa di service.
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  readonly value!: number;

  // Batas potongan per unit (terutama untuk PERCENT).
  @OptionalNullable()
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  readonly maxAmount?: number | null;

  @OptionalNullable()
  @Type(() => Date)
  @IsDate()
  readonly startsAt?: Date | null;

  @OptionalNullable()
  @Type(() => Date)
  @IsDate()
  readonly endsAt?: Date | null;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NameTranslationDTO)
  readonly translations!: NameTranslationDTO[];
}

// Semua opsional.
export class UpdateDiscountDTO {
  @OptionalNotNull()
  @IsEnum(DiscountType)
  readonly type?: DiscountType;

  @OptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  readonly value?: number;

  @OptionalNullable()
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  readonly maxAmount?: number | null;

  @OptionalNullable()
  @Type(() => Date)
  @IsDate()
  readonly startsAt?: Date | null;

  @OptionalNullable()
  @Type(() => Date)
  @IsDate()
  readonly endsAt?: Date | null;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;

  @OptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NameTranslationDTO)
  readonly translations?: NameTranslationDTO[];
}

/**
 * Pasang atau lepas diskon pada varian produk (`ProductVariant.id`). Varian harus
 * berjenis sama dengan `Discount.target`; varian yang memakai diskon lain diganti.
 * `replace` true: varian lain yang memakai diskon ini dan tidak ada di `attach` dilepas.
 */
export class DiscountTargetsDTO {
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly attach?: number[];

  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly detach?: number[];

  @OptionalNotNull()
  @IsBoolean()
  readonly replace?: boolean;
}
