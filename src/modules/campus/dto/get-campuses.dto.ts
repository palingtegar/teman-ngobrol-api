import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { Continent } from "../../../generated/prisma/client";
import { ToInt } from "../../../utils/query-fields";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const CAMPUS_STATUSES = ["all", "active", "inactive"] as const;
export const CAMPUS_SORTABLE_FIELDS = [
  "order",
  "name",
  "countryCode",
  "createdAt",
] as const;

/** Master data kampus untuk admin (dipaginasi). */
export class GetAdminCampusesDTO extends PageQueryParams {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsEnum(Continent)
  readonly continent?: Continent;

  @IsOptional()
  @IsIn(CAMPUS_STATUSES)
  readonly status: (typeof CAMPUS_STATUSES)[number] = "all";

  @IsOptional()
  @IsIn(CAMPUS_SORTABLE_FIELDS)
  readonly sortBy: (typeof CAMPUS_SORTABLE_FIELDS)[number] = "order";
}

/** Showcase publik: kampus aktif per benua, dibatasi per benua. */
export class GetCampusShowcaseDTO {
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(50)
  readonly perContinent: number = 24;
}
