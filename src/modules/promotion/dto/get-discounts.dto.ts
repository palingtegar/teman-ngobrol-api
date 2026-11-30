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
import { DiscountTarget, DiscountType } from "../../../generated/prisma/client";
import { ToBoolean, ToInt, ToList } from "../../../utils/query-fields";
import { PageQueryAllParams } from "../../pagination/dto/pagination.dto";
import { PROMOTION_STATES, PromotionState } from "../promotion-state";

export const DISCOUNT_SORT_FIELDS = [
  "createdAt",
  "updatedAt",
  "startsAt",
  "endsAt",
  "value",
] as const;

export const DELETED_FILTERS = ["exclude", "include", "only"] as const;

/** Daftar diskon (khusus pengelola). */
export class GetDiscountsDTO extends PageQueryAllParams {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @IsOptional()
  @ToList()
  @ArrayMaxSize(5)
  @IsEnum(DiscountType, { each: true })
  readonly type?: DiscountType[];

  @IsOptional()
  @ToList()
  @ArrayMaxSize(10)
  @IsEnum(DiscountTarget, { each: true })
  readonly target?: DiscountTarget[];

  // Keadaan pada saat ini (lihat promotion-state.ts).
  @IsOptional()
  @ToList()
  @ArrayMaxSize(4)
  @IsIn(PROMOTION_STATES, { each: true })
  readonly state?: PromotionState[];

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  readonly createdById?: number;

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
  @IsIn(DISCOUNT_SORT_FIELDS)
  readonly sortBy: (typeof DISCOUNT_SORT_FIELDS)[number] = "createdAt";
}
