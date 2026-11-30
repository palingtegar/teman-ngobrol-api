import { IsOptional, IsString, MaxLength } from "class-validator";

export class GetProvincesDTO {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}
