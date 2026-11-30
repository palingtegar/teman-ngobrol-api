import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";
import { ToBoolean, ToInt } from "../../../utils/query-fields";
import { SortOrder } from "../types";

// Parameter paginasi dasar untuk daftar baru: `page`, `take`, `sortOrder`.
// Kolom urut (`sortBy`) dideklarasikan oleh DTO turunan dengan daftar putih
// (@IsIn) supaya klien tidak bisa mengurutkan menurut kolom sembarang.
// Memakai ToInt yang ketat: "12abc" ditolak (bukan diam-diam dibaca 12).
export class PageQueryParams {
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(100)
  readonly take: number = 10;

  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  readonly page: number = 1;

  @IsOptional()
  @IsEnum(SortOrder)
  readonly sortOrder: SortOrder = SortOrder.DESC;
}

// Halaman + rentang waktu pembuatan (`createdFrom`/`createdTo`, ISO 8601, batas
// inklusif). Dipakai daftar berfilter tanggal.
export class PageQueryRangeParams extends PageQueryParams {
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  readonly createdFrom?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  readonly createdTo?: Date;
}

// Untuk daftar yang boleh meminta SEMUA baris tanpa halaman (`all=true`): tabel
// admin kecil dan pilihan dropdown. Jangan dipakai untuk daftar publik atau tabel
// besar.
export class PageQueryAllParams extends PageQueryParams {
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  readonly all: boolean = false;
}

export class PaginationQueryParams {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => parseInt(value))
  readonly take: number = 5;

  // `page=0` atau negatif membuat `skip` di service negatif dan Prisma
  // melempar galat mentah (500), bukan 400.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Transform(({ value }) => parseInt(value))
  readonly page: number = 1;

  @IsOptional()
  @IsString()
  readonly sortBy: string = "createdAt";

  @IsOptional()
  @IsEnum(SortOrder)
  readonly sortOrder: SortOrder = SortOrder.DESC;

  @Transform(({ value }) => value === "true")
  @IsOptional()
  readonly all: boolean = false;
}
