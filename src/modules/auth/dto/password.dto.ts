import { IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";

export class SetPasswordDTO {
  // Wajib bila akun sudah punya password (ganti); dicek di PasswordService.
  @OptionalNotNull()
  @IsString()
  readonly currentPassword?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  readonly password!: string;

  @IsNotEmpty()
  @IsString()
  readonly passwordConfirmation!: string;
}
