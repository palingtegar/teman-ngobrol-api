import {
  ArrayMaxSize,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { OrderStatus, OrderType } from "../../../generated/prisma/client";
import { ToList } from "../../../utils/query-fields";
import { PageQueryRangeParams } from "../../pagination/dto/pagination.dto";

export const ORDER_SOURCES = ["MANAGED", "SELF"] as const;
export const ORDER_SORT_FIELDS = ["createdAt", "total", "paidAt"] as const;

/** Daftar Order untuk dashboard (ADMIN, SUPERADMIN). Filter dan urutan dihitung di API. */
export class GetOrdersDTO extends PageQueryRangeParams {
  // Nomor Order, nama atau email pemesan, atau email akun pembeli.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @IsOptional()
  @ToList()
  @ArrayMaxSize(4)
  @IsEnum(OrderStatus, { each: true })
  readonly status?: OrderStatus[];

  @IsOptional()
  @ToList()
  @ArrayMaxSize(2)
  @IsEnum(OrderType, { each: true })
  readonly orderType?: OrderType[];

  @IsOptional()
  @IsIn(ORDER_SOURCES)
  readonly source?: (typeof ORDER_SOURCES)[number];

  @IsOptional()
  @IsIn(ORDER_SORT_FIELDS)
  readonly sortBy: (typeof ORDER_SORT_FIELDS)[number] = "createdAt";
}
