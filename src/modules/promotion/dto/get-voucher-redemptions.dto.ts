import {
  ArrayMaxSize,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { VoucherRedemptionStatus } from "../../../generated/prisma/client";
import { ToList } from "../../../utils/query-fields";
import { PageQueryAllParams } from "../../pagination/dto/pagination.dto";

export const REDEMPTION_SORT_FIELDS = ["createdAt", "discountAmount"] as const;

/** Riwayat pemakaian satu voucher (khusus pengelola). */
export class GetVoucherRedemptionsDTO extends PageQueryAllParams {
  // Email atau nama pembeli.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @IsOptional()
  @ToList()
  @ArrayMaxSize(3)
  @IsEnum(VoucherRedemptionStatus, { each: true })
  readonly status?: VoucherRedemptionStatus[];

  @IsOptional()
  @IsIn(REDEMPTION_SORT_FIELDS)
  readonly sortBy: (typeof REDEMPTION_SORT_FIELDS)[number] = "createdAt";
}
