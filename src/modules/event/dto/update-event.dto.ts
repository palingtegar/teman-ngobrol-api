import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { EventFormat, ProductStatus } from "../../../generated/prisma/client";
import {
  EventAddressInputDTO,
  EventSpeakerInputDTO,
} from "./create-event.dto";

export class UpdateEventDTO {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly title?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly categoryIds?: number[];

  @IsOptional()
  @IsBoolean()
  readonly isFeatured?: boolean;

  @IsOptional()
  @IsEnum(ProductStatus)
  readonly status?: ProductStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly summary?: string | null;

  @IsOptional()
  @IsString()
  readonly description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly thumbnailUrl?: string | null;

  @IsOptional()
  @IsEnum(EventFormat)
  readonly format?: EventFormat;

  @IsOptional()
  @IsDateString()
  readonly startAt?: string;

  @IsOptional()
  @IsDateString()
  readonly endAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly meetingUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly meetingId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly meetingPasscode?: string | null;

  @IsOptional()
  @IsDateString()
  readonly registrationCloseAt?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EventSpeakerInputDTO)
  readonly speakers?: EventSpeakerInputDTO[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EventAddressInputDTO)
  readonly addresses?: EventAddressInputDTO[];
}
