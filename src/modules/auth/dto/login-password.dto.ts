import { IsEmail, IsNotEmpty, IsString, MaxLength } from "class-validator";
import { DeviceInfoDTO } from "./device-info.dto";

export class LoginPasswordDTO extends DeviceInfoDTO {
  @IsNotEmpty()
  @IsEmail()
  readonly email!: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  readonly password!: string;
}
