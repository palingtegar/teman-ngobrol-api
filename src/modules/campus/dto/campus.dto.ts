import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { Continent } from "../../../generated/prisma/client";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Logo: URL absolut (hasil upload) atau path aset web (mis. /images/universities/mit.svg).
const LOGO_URL_PATTERN = /^(https?:\/\/|\/)\S+$/;
// ISO 3166-1 alpha-2; dikirim huruf kecil pun diterima lalu dibesarkan.
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
const toUpper = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

export class CreateCampusDTO {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  readonly name!: string;

  @IsString()
  @MaxLength(150)
  @Matches(SLUG_PATTERN)
  readonly slug!: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(80)
  readonly shortName?: string | null;

  @IsString()
  @MaxLength(500)
  @Matches(LOGO_URL_PATTERN)
  readonly logoUrl!: string;

  @OptionalNotNull()
  @IsBoolean()
  readonly logoWide?: boolean;

  @Transform(toUpper)
  @Matches(COUNTRY_CODE_PATTERN)
  readonly countryCode!: string;

  @IsEnum(Continent)
  readonly continent!: Continent;

  @OptionalNullable()
  @IsString()
  @MaxLength(120)
  readonly city?: string | null;

  @OptionalNullable()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  readonly websiteUrl?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly description?: string | null;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(9999)
  readonly order?: number;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;

  /** Artikel dedicated kampus; null = belum ada. */
  @OptionalNullable()
  @IsInt()
  @Min(1)
  readonly articleId?: number | null;
}

export class UpdateCampusDTO {
  @OptionalNotNull()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  readonly name?: string;

  @OptionalNotNull()
  @IsString()
  @MaxLength(150)
  @Matches(SLUG_PATTERN)
  readonly slug?: string;

  @OptionalNullable()
  @IsString()
  @MaxLength(80)
  readonly shortName?: string | null;

  @OptionalNotNull()
  @IsString()
  @MaxLength(500)
  @Matches(LOGO_URL_PATTERN)
  readonly logoUrl?: string;

  @OptionalNotNull()
  @IsBoolean()
  readonly logoWide?: boolean;

  @OptionalNotNull()
  @Transform(toUpper)
  @Matches(COUNTRY_CODE_PATTERN)
  readonly countryCode?: string;

  @OptionalNotNull()
  @IsEnum(Continent)
  readonly continent?: Continent;

  @OptionalNullable()
  @IsString()
  @MaxLength(120)
  readonly city?: string | null;

  @OptionalNullable()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  readonly websiteUrl?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly description?: string | null;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(9999)
  readonly order?: number;

  @OptionalNotNull()
  @IsBoolean()
  readonly isActive?: boolean;

  @OptionalNullable()
  @IsInt()
  @Min(1)
  readonly articleId?: number | null;
}
