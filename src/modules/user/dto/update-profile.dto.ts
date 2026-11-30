import { IsIn, IsString, MaxLength, MinLength } from "class-validator";
import { SUPPORTED_LOCALES } from "../../../i18n";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";

export class UpdateProfileDTO {
  // Kolomnya nullable di schema, tapi nama lengkap tidak boleh dikosongkan
  // lewat API (form web juga mewajibkannya).
  @OptionalNotNull()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  readonly fullName?: string;

  // `null` = kosongkan.
  @OptionalNullable()
  @IsString()
  @MaxLength(100)
  readonly displayName?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(20)
  readonly phone?: string | null;

  // Bahasa pilihan user; web menyimpannya juga di cookie `locale`.
  @OptionalNotNull()
  @IsIn(SUPPORTED_LOCALES)
  readonly locale?: string;
}
