import { PinPolicy } from "../../../generated/prisma/client";
import { IsEnum, IsNotEmpty, IsString, Length, Matches } from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";

const PIN_RULE = { pattern: /^\d{6}$/, message: "validation.pin" };

// pinToken boleh dari body (mobile) atau cookie (web / Google redirect)
class PinChallengeDTO {
  @OptionalNotNull()
  @IsString()
  readonly pinToken?: string;
}

export class VerifyLoginPinDTO extends PinChallengeDTO {
  @IsNotEmpty()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly pin!: string;
}

export class ForgotPinDTO extends PinChallengeDTO {}

// Reset PIN saat login, langkah 1: verifikasi kode dari email.
export class VerifyLoginResetCodeDTO extends PinChallengeDTO {
  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  readonly code!: string;
}

// Reset PIN saat login, langkah 2: PIN baru dengan resetToken dari langkah 1.
export class ResetPinDTO extends PinChallengeDTO {
  @IsNotEmpty()
  @IsString()
  readonly resetToken!: string;

  @IsNotEmpty()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly newPin!: string;
}

export class SetPinDTO {
  @IsNotEmpty()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly pin!: string;

  // Wajib saat PIN sudah aktif (ganti PIN); dicek di PinService.
  @OptionalNotNull()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly currentPin?: string;

  @OptionalNotNull()
  @IsEnum(PinPolicy)
  readonly policy?: PinPolicy;
}

export class RemovePinDTO {
  @IsNotEmpty()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly pin!: string;
}

export class UpdatePinPolicyDTO {
  @IsNotEmpty()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly pin!: string;

  @IsNotEmpty()
  @IsEnum(PinPolicy)
  readonly policy!: PinPolicy;
}

// Reset PIN dari sesi login: langkah 1, verifikasi kode dari email.
export class VerifyResetPinCodeDTO {
  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  readonly code!: string;
}

// Reset PIN dari sesi login: langkah 2, PIN baru dengan token dari langkah 1.
export class ResetPinWithTokenDTO {
  @IsNotEmpty()
  @IsString()
  readonly resetToken!: string;

  @IsNotEmpty()
  @Matches(PIN_RULE.pattern, { message: PIN_RULE.message })
  readonly newPin!: string;
}
