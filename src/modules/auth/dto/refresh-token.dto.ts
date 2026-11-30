import { IsString } from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";

export class RefreshTokenDTO {
  @OptionalNotNull()
  @IsString()
  readonly refreshToken?: string;
}
