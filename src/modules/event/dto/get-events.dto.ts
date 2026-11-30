import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { EventFormat, ProductStatus } from "../../../generated/prisma/client";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const EVENT_TIME_STATUSES = ["upcoming", "past", "all"] as const;
export type EventTimeStatus = (typeof EVENT_TIME_STATUSES)[number];

export const EVENT_SORTABLE_FIELDS = [
  "startAt",
  "createdAt",
  "updatedAt",
  "title",
] as const;
export type EventSortableField = (typeof EVENT_SORTABLE_FIELDS)[number];

export class GetEventsDTO extends PageQueryParams {
  @IsOptional()
  @IsIn(EVENT_TIME_STATUSES)
  readonly status: EventTimeStatus = "all";

  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly category?: string;

  @IsOptional()
  @IsEnum(EventFormat)
  readonly format?: EventFormat;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsIn(EVENT_SORTABLE_FIELDS)
  readonly sortBy: EventSortableField = "startAt";
}

export class GetAdminEventsDTO extends GetEventsDTO {
  @IsOptional()
  @IsEnum(ProductStatus)
  readonly productStatus?: ProductStatus;
}
