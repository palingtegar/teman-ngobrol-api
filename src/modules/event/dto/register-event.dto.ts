import { IsInt, IsOptional, Min } from "class-validator";

export class RegisterEventDTO {
  @IsOptional()
  @IsInt()
  @Min(1)
  readonly variantId?: number;
}
