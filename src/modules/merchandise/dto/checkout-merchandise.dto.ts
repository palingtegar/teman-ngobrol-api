import { Transform, Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import {
  toUpperCode,
  VOUCHER_CODE_PATTERN,
} from "../../promotion/dto/voucher.dto";

export class CheckoutMerchItemDTO {
  @IsInt()
  @Min(1)
  readonly variantId!: number;

  @IsInt()
  @Min(1)
  @Max(20)
  readonly quantity!: number;
}

export class CheckoutMerchandiseDTO {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CheckoutMerchItemDTO)
  readonly items!: CheckoutMerchItemDTO[];

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly shippingAddressId?: number;

  @IsOptional()
  @Transform(toUpperCode)
  @Matches(VOUCHER_CODE_PATTERN)
  readonly voucherCode?: string;
}
