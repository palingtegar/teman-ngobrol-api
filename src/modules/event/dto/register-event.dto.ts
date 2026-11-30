import { Transform } from "class-transformer";
import { IsInt, IsOptional, Matches, Min } from "class-validator";
import {
  toUpperCode,
  VOUCHER_CODE_PATTERN,
} from "../../promotion/dto/voucher.dto";

export class RegisterEventDTO {
  @IsOptional()
  @IsInt()
  @Min(1)
  readonly variantId?: number;

  @IsOptional()
  @Transform(toUpperCode)
  @Matches(VOUCHER_CODE_PATTERN)
  readonly voucherCode?: string;
}
