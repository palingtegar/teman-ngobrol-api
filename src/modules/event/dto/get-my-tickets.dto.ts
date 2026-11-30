import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { EntitlementStatus } from "../../../generated/prisma/client";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";
import { EVENT_TIME_STATUSES, EventTimeStatus } from "./get-events.dto";

export const TICKET_SORTABLE_FIELDS = ["createdAt", "startAt"] as const;
export type TicketSortableField = (typeof TICKET_SORTABLE_FIELDS)[number];

/** Daftar E-Ticket milik pengguna yang login, selalu terpaginasi. */
export class GetMyTicketsDTO extends PageQueryParams {
  @IsOptional()
  @IsEnum(EntitlementStatus)
  readonly status?: EntitlementStatus;

  @IsOptional()
  @IsIn(EVENT_TIME_STATUSES)
  readonly eventStatus: EventTimeStatus = "all";

  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsIn(TICKET_SORTABLE_FIELDS)
  readonly sortBy: TicketSortableField = "createdAt";
}
