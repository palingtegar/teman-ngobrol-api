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
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const MY_ORDER_SORTABLE_FIELDS = [
  "createdAt",
  "total",
  "paidAt",
] as const;
export type MyOrderSortableField = (typeof MY_ORDER_SORTABLE_FIELDS)[number];

/** Daftar pesanan milik pengguna yang login, selalu terpaginasi. */
export class GetMyOrdersDTO extends PageQueryParams {
  // Tab status: satu atau beberapa (mis. EXPIRED,CANCELED untuk "ditutup").
  @IsOptional()
  @ToList()
  @ArrayMaxSize(4)
  @IsEnum(OrderStatus, { each: true })
  readonly status?: OrderStatus[];

  // Jenis pesanan: TICKET, DIGITAL_PRODUCT, MERCH (satu atau beberapa).
  @IsOptional()
  @ToList()
  @ArrayMaxSize(3)
  @IsEnum(OrderType, { each: true })
  readonly orderType?: OrderType[];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsIn(MY_ORDER_SORTABLE_FIELDS)
  readonly sortBy: MyOrderSortableField = "createdAt";
}
