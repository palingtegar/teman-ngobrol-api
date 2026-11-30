import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class GetCitiesDTO {
  @Transform(({ value }) => parseInt(value))
  @IsInt()
  @Min(1)
  readonly provinceId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}
