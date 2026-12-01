import { Type } from "class-transformer";
import { IsDate, IsEnum, IsOptional } from "class-validator";
import { ProductStatus } from "../../../generated/prisma/client";

/** Rentang maksimal satu permintaan kalender (bulan + minggu tepi). */
export const EVENT_CALENDAR_MAX_DAYS = 62;

/**
 * Event yang jadwalnya beririsan dengan rentang [from, to) untuk kalender admin
 * (hari / minggu / bulan / daftar harian). Tanpa halaman; rentang dibatasi.
 */
export class GetEventCalendarDTO {
  @Type(() => Date)
  @IsDate()
  readonly from!: Date;

  @Type(() => Date)
  @IsDate()
  readonly to!: Date;

  @IsOptional()
  @IsEnum(ProductStatus)
  readonly productStatus?: ProductStatus;
}
