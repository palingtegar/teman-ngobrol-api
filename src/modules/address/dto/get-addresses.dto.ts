import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { AddressPurpose } from "../../../generated/prisma/client";
import { PageQueryAllParams } from "../../pagination/dto/pagination.dto";

export const ADDRESS_SORT_FIELDS = [
  "label",
  "createdAt",
  "updatedAt",
] as const;

export class GetAddressesDTO extends PageQueryAllParams {
  @IsOptional()
  @IsEnum(AddressPurpose)
  readonly purpose?: AddressPurpose;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @IsOptional()
  @IsIn(ADDRESS_SORT_FIELDS)
  readonly sortBy: (typeof ADDRESS_SORT_FIELDS)[number] = "createdAt";
}
