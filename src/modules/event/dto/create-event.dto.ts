import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { EventFormat, ProductStatus } from "../../../generated/prisma/client";

export class EventVariantInputDTO {
  @IsString()
  @MaxLength(120)
  readonly name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly sku?: string;

  @IsInt()
  @Min(0)
  readonly price!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly discountId?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  readonly stock?: number | null;

  @IsOptional()
  @IsBoolean()
  readonly isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  readonly order?: number;
}

export class EventSpeakerInputDTO {
  @IsOptional()
  @IsInt()
  @Min(1)
  readonly userId?: number | null;

  @IsString()
  @MaxLength(120)
  readonly name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly avatarUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly topic?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  readonly order?: number;
}

export class EventAddressInputDTO {
  @IsString()
  @MaxLength(200)
  readonly venueName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  readonly label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly mapsUrl?: string;

  @IsOptional()
  @IsBoolean()
  readonly isPrimary?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  readonly order?: number;

  @IsString()
  @MaxLength(500)
  readonly street!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  readonly notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5)
  readonly postalCode?: string;

  @IsInt()
  @Min(1)
  readonly subdistrictId!: number;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly latitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly longitude?: number;
}

export class CreateEventDTO {
  @IsString()
  @MaxLength(160)
  readonly slug!: string;

  @IsString()
  @MaxLength(200)
  readonly title!: string;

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
  readonly summary?: string;

  @IsOptional()
  @IsString()
  readonly description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly thumbnailUrl?: string;

  @IsEnum(EventFormat)
  readonly format!: EventFormat;

  @IsDateString()
  readonly startAt!: string;

  @IsDateString()
  readonly endAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly meetingUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly meetingId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly meetingPasscode?: string;

  @IsOptional()
  @IsDateString()
  readonly registrationCloseAt?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => EventVariantInputDTO)
  readonly variants!: EventVariantInputDTO[];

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
