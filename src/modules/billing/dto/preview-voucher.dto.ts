import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import {
  toUpperCode,
  VOUCHER_CODE_PATTERN,
} from "../../promotion/dto/voucher.dto";

export class PreviewVoucherItemDTO {
  @IsInt()
  @Min(1)
  readonly variantId!: number;

  @IsInt()
  @Min(1)
  @Max(20)
  readonly quantity!: number;
}

/** Cek kode voucher terhadap calon pesanan (sebelum register / checkout). */
export class PreviewVoucherDTO {
  @Transform(toUpperCode)
  @Matches(VOUCHER_CODE_PATTERN)
  readonly voucherCode!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PreviewVoucherItemDTO)
  readonly items!: PreviewVoucherItemDTO[];
}
