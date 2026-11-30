import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class GetSubdistrictsDTO {
  @Transform(({ value }) => parseInt(value))
  @IsInt()
  @Min(1)
  readonly districtId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}
