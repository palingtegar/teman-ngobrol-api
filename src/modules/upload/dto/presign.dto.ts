import { IsIn, IsNotEmpty, IsString } from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";

const ALLOWED_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;

export class PresignDTO {
  @IsNotEmpty()
  @IsString()
  readonly filename!: string;

  @IsNotEmpty()
  @IsIn(ALLOWED_CONTENT_TYPES, {
    message: "validation.contentType",
  })
  readonly contentType!: string;

  @OptionalNotNull()
  @IsString()
  readonly folder?: string;
}
