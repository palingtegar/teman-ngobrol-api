import { IsEmail, IsNotEmpty } from "class-validator";

export class IdentifyDTO {
  @IsNotEmpty()
  @IsEmail()
  readonly email!: string;
}
