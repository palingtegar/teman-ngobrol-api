import { IsEmail, IsNotEmpty, IsString, Length } from "class-validator";
import { DeviceInfoDTO } from "./device-info.dto";

export class VerifyLoginOtpDTO extends DeviceInfoDTO {
  @IsNotEmpty()
  @IsEmail()
  readonly email!: string;

  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  readonly code!: string;
}
