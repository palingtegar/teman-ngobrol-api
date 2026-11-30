import { IsString, Length } from "class-validator";

// Kode bahasa berupa string (bukan enum): divalidasi terhadap SUPPORTED_LOCALES
// di service, supaya menambah bahasa tidak perlu migrasi.
export class NameTranslationDTO {
  @IsString()
  @Length(2, 10)
  readonly locale!: string;

  @IsString()
  @Length(1, 150)
  readonly name!: string;
}
