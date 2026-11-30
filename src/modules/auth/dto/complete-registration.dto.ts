import { Transform } from "class-transformer";
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";
import { DeviceInfoDTO } from "./device-info.dto";

export class CompleteRegistrationDTO extends DeviceInfoDTO {
  @IsNotEmpty()
  @IsString()
  readonly registrationToken!: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  readonly fullName!: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  readonly password!: string;

  @IsNotEmpty()
  @IsString()
  readonly passwordConfirmation!: string;

  /**
   * Nomor WhatsApp aktif, mis. 081234567890 atau +6281234567890; disimpan di profil
   * (`users.phone`) dan dipakai mengisi checkout. Opsional di API (klien lama, login
   * Google); form web mewajibkannya.
   */
  @OptionalNotNull()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.replace(/[\s-]/g, "") : value,
  )
  @Matches(/^\+?[0-9]{8,15}$/)
  readonly phone?: string;
}
