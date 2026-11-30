import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { VoucherTarget, VoucherType } from "../../../generated/prisma/client";
import { ToBoolean, ToInt, ToList } from "../../../utils/query-fields";
import { PageQueryAllParams } from "../../pagination/dto/pagination.dto";
import { PROMOTION_STATES, PromotionState } from "../promotion-state";
import { DELETED_FILTERS } from "./get-discounts.dto";

export const VOUCHER_SORT_FIELDS = [
  "createdAt",
  "updatedAt",
  "startsAt",
  "endsAt",
  "usedCount",
  "value",
  "code",
] as const;

const id = () => [IsOptional(), ToInt(), IsInt(), Min(1), Max(2_147_483_647)];
const decorate =
  (...ds: PropertyDecorator[]): PropertyDecorator =>
  (target, key) =>
    ds.forEach((d) => d(target, key));

/** Daftar voucher (khusus pengelola). */
export class GetVouchersDTO extends PageQueryAllParams {
  // Kode (mengandung) atau nama.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @IsOptional()
  @ToList()
  @ArrayMaxSize(5)
  @IsEnum(VoucherType, { each: true })
  readonly type?: VoucherType[];

  @IsOptional()
  @ToList()
  @ArrayMaxSize(10)
  @IsEnum(VoucherTarget, { each: true })
  readonly target?: VoucherTarget[];

  @IsOptional()
  @ToList()
  @ArrayMaxSize(4)
  @IsIn(PROMOTION_STATES, { each: true })
  readonly state?: PromotionState[];

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  readonly isActive?: boolean;

  @decorate(...id())
  readonly createdById?: number;

  // Voucher yang berlaku untuk produk ini: jenis sama dan tanpa batasan produk
  // atau produk ini termasuk batasannya.
  @decorate(...id())
  readonly productId?: number;

  @IsOptional()
  @IsIn(DELETED_FILTERS)
  readonly deleted: (typeof DELETED_FILTERS)[number] = "exclude";

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  readonly createdFrom?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  readonly createdTo?: Date;

  @IsOptional()
  @IsIn(VOUCHER_SORT_FIELDS)
  readonly sortBy: (typeof VOUCHER_SORT_FIELDS)[number] = "createdAt";
}
