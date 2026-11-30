import { OtpPurpose } from "../../../generated/prisma/client";
import { IsEmail, IsEnum, IsNotEmpty } from "class-validator";

// Hanya OTP tahap pra-login yang bisa di-resend lewat endpoint publik.
// SET_PIN/REMOVE_PIN tidak lagi dipakai (di sesi login, PIN diubah dengan PIN
// saat ini); RESET_PIN lewat login/pin/forgot (butuh pinToken).
export const EMAIL_RESENDABLE = [
  OtpPurpose.REGISTER,
  OtpPurpose.LOGIN,
] as const;
export type EmailResendablePurpose = (typeof EMAIL_RESENDABLE)[number];

export class ResendOtpDTO {
  @IsNotEmpty()
  @IsEmail()
  readonly email!: string;

  @IsEnum(Object.fromEntries(EMAIL_RESENDABLE.map((p) => [p, p])), {
    message: "validation.otpPurpose",
  })
  readonly purpose!: EmailResendablePurpose;
}
