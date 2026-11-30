import { IsOptional, IsString, MaxLength } from "class-validator";

/**
 * Nama wilayah dari geocoder luar (mis. komponen alamat Google Maps) untuk dicocokkan ke
 * rantai wilayah kita. `district` dan `subdistrict` boleh berisi beberapa kandidat
 * dipisah "|" (Google menaruh kelurahan di komponen berbeda-beda).
 */
export class ResolveRegionDTO {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly province?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  readonly district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly subdistrict?: string;
}
