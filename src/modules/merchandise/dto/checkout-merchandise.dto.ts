import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from "class-validator";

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
}
