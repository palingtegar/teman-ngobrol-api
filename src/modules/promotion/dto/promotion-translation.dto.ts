import { IsString, Length, MaxLength } from "class-validator";
import { OptionalNullable } from "../../../utils/optional-field";

// Terjemahan voucher: nama + deskripsi opsional. (Diskon memakai NameTranslationDTO.)
export class VoucherTranslationDTO {
  @IsString()
  @Length(2, 10)
  readonly locale!: string;

  @IsString()
  @Length(1, 150)
  readonly name!: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly description?: string | null;

  // Catatan syarat dan ketentuan tambahan; hanya informasi, tidak ditegakkan sistem.
  @OptionalNullable()
  @IsString()
  @MaxLength(1000)
  readonly terms?: string | null;
}
