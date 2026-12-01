import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { ArticleStatus, ArticleType } from "../../../generated/prisma/client";
import {
  OptionalNotNull,
  OptionalNullable,
} from "../../../utils/optional-field";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Gambar: URL absolut (hasil upload) atau path aset web.
const IMAGE_URL_PATTERN = /^(https?:\/\/|\/)\S+$/;
export const ARTICLE_LOCALES = ["id", "en"] as const;

/** Kolom yang sama untuk buat & ubah (semua opsional). */
class ArticleFieldsDTO {
  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  readonly subtitle?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(1000)
  readonly excerpt?: string | null;

  /** Dokumen Tiptap (JSON). HTML `body` dirender ulang oleh API. */
  @OptionalNullable()
  @IsObject()
  readonly bodyJson?: Record<string, unknown> | null;

  @OptionalNotNull()
  @IsEnum(ArticleStatus)
  readonly status?: ArticleStatus;

  /** Wajib saat status SCHEDULED. */
  @OptionalNullable()
  @IsDateString()
  readonly publishScheduledAt?: string | null;

  @OptionalNotNull()
  @IsIn(ARTICLE_LOCALES)
  readonly locale?: (typeof ARTICLE_LOCALES)[number];

  @OptionalNullable()
  @IsString()
  @MaxLength(500)
  @Matches(IMAGE_URL_PATTERN)
  readonly primaryImageUrl?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(255)
  readonly primaryImageAlt?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(60)
  readonly metaTitle?: string | null;

  @OptionalNullable()
  @IsString()
  @MaxLength(160)
  readonly metaDescription?: string | null;

  @OptionalNotNull()
  @IsBoolean()
  readonly isFeatured?: boolean;

  /** Type CAMPUS: kampus yang halamannya memakai artikel ini; null = lepas. */
  @OptionalNullable()
  @IsInt()
  @Min(1)
  readonly campusId?: number | null;

  /** Type ARTICLE: kampus yang dibahas. Dikirim = mengganti seluruh daftar. */
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  readonly campusIds?: number[];
}

export class CreateArticleDTO extends ArticleFieldsDTO {
  /** Tidak bisa diubah setelah dibuat. */
  @IsEnum(ArticleType)
  readonly type!: ArticleType;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  readonly title!: string;

  @IsString()
  @MaxLength(255)
  @Matches(SLUG_PATTERN)
  readonly slug!: string;
}

export class UpdateArticleDTO extends ArticleFieldsDTO {
  @OptionalNotNull()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  readonly title?: string;

  @OptionalNotNull()
  @IsString()
  @MaxLength(255)
  @Matches(SLUG_PATTERN)
  readonly slug?: string;
}
