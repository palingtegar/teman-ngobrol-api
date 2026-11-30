import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { VoucherTarget, VoucherType } from "../../../generated/prisma/client";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";
import { MAX_INT4 } from "./discount.dto";
import { VoucherTranslationDTO } from "./promotion-translation.dto";

// Huruf besar, angka, `-` dan `_`; 3-40 karakter. Huruf kecil diterima lalu
// diubah ke huruf besar.
export const VOUCHER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;
export const toUpperCode = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

class VoucherRulesDTO {
  // PERCENT: 1..100. FIXED: Rupiah.
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(MAX_INT4)
  readonly value?: number;

  @OptionalNullable()
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  readonly maxAmount?: number | null;

  @OptionalNullable()
  @IsInt()
  @Min(0)
  @Max(MAX_INT4)
  readonly minSubtotal?: number | null;

  @OptionalNullable()
  @IsInt()
  @Min(1)
  @Max(MAX_INT4)
  readonly usageLimit?: number | null;

  @OptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(1000)
  readonly perUserLimit?: number;

  @OptionalNotNull()
  @IsBoolean()
  readonly stackWithDiscount?: boolean;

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

  // Batasan produk (jenis harus sama dengan target). Kosong = semua produk sejenis.
  // Saat ubah: dikirim = mengganti seluruh daftar.
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly productIds?: number[];
}

export class CreateVoucherDTO extends VoucherRulesDTO {
  @Transform(toUpperCode)
  @Matches(VOUCHER_CODE_PATTERN, { message: "Kode voucher tidak valid" })
  readonly code!: string;

  // Jenis sasaran; bawaan PLAN. Tidak bisa diubah setelah dibuat.
  @OptionalNotNull()
  @IsEnum(VoucherTarget)
  readonly target?: VoucherTarget;

  @IsEnum(VoucherType)
  readonly type!: VoucherType;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => VoucherTranslationDTO)
  readonly translations!: VoucherTranslationDTO[];
}

// `code` tidak bisa diubah.
export class UpdateVoucherDTO extends VoucherRulesDTO {
  @OptionalNotNull()
  @IsEnum(VoucherType)
  readonly type?: VoucherType;

  @OptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => VoucherTranslationDTO)
  readonly translations?: VoucherTranslationDTO[];
}
