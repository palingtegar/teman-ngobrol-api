import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { AddressPurpose } from "../../../generated/prisma/client";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";

export const MAX_DOMICILE_ADDRESSES = 1;
export const MAX_SHIPPING_ADDRESSES = 5;
export const MAX_ADDRESS_BY_PURPOSE: Record<AddressPurpose, number> = {
  DOMICILE: MAX_DOMICILE_ADDRESSES,
  SHIPPING: MAX_SHIPPING_ADDRESSES,
};

export class CreateAddressDTO {
  @OptionalNotNull()
  @IsEnum(AddressPurpose)
  readonly purpose?: AddressPurpose;

  @IsString()
  @Length(1, 50)
  readonly label!: string;

  @OptionalNullable()
  @IsString()
  @Length(1, 100)
  readonly recipientName?: string | null;

  @OptionalNullable()
  @IsString()
  @Length(6, 20)
  readonly recipientPhone?: string | null;

  @OptionalNotNull()
  @IsBoolean()
  readonly isDefault?: boolean;

  @IsString()
  @Length(1, 500)
  readonly street!: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly notes?: string | null;

  @OptionalNullable()
  @Matches(/^\d{5}$/, { message: "Kode pos harus 5 digit" })
  readonly postalCode?: string | null;

  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  readonly subdistrictId!: number;

  // Koordinat opsional, tetapi berpasangan.
  @OptionalNotNull()
  @IsNumber({ maxDecimalPlaces: 6 })
  @IsLatitude()
  readonly latitude?: number;

  @OptionalNotNull()
  @IsNumber({ maxDecimalPlaces: 6 })
  @IsLongitude()
  readonly longitude?: number;
}

export class UpdateAddressDTO {
  @OptionalNotNull()
  @IsEnum(AddressPurpose)
  readonly purpose?: AddressPurpose;

  @OptionalNotNull()
  @IsString()
  @Length(1, 50)
  readonly label?: string;

  @OptionalNullable()
  @IsString()
  @Length(1, 100)
  readonly recipientName?: string | null;

  @OptionalNullable()
  @IsString()
  @Length(6, 20)
  readonly recipientPhone?: string | null;

  @OptionalNotNull()
  @IsBoolean()
  readonly isDefault?: boolean;

  @OptionalNotNull()
  @IsString()
  @Length(1, 500)
  readonly street?: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly notes?: string | null;

  @OptionalNullable()
  @Matches(/^\d{5}$/, { message: "Kode pos harus 5 digit" })
  readonly postalCode?: string | null;

  @OptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  readonly subdistrictId?: number;

  @OptionalNotNull()
  @IsNumber({ maxDecimalPlaces: 6 })
  @IsLatitude()
  readonly latitude?: number;

  @OptionalNotNull()
  @IsNumber({ maxDecimalPlaces: 6 })
  @IsLongitude()
  readonly longitude?: number;
}
