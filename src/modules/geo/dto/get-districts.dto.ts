import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class GetDistrictsDTO {
  @Transform(({ value }) => parseInt(value))
  @IsInt()
  @Min(1)
  readonly cityId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}
