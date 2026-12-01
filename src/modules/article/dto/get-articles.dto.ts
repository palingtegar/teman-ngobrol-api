import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { ArticleStatus, ArticleType } from "../../../generated/prisma/client";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const ARTICLE_SORTABLE_FIELDS = [
  "updatedAt",
  "publishedAt",
  "createdAt",
  "title",
] as const;

/** Daftar artikel untuk admin (semua type & status, kecuali terhapus). */
export class GetAdminArticlesDTO extends PageQueryParams {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsEnum(ArticleType)
  readonly type?: ArticleType;

  @IsOptional()
  @IsEnum(ArticleStatus)
  readonly status?: ArticleStatus;

  @IsOptional()
  @IsIn(ARTICLE_SORTABLE_FIELDS)
  readonly sortBy: (typeof ARTICLE_SORTABLE_FIELDS)[number] = "updatedAt";
}

/** Daftar publik: hanya type ARTICLE yang sudah terbit. */
export class GetArticlesDTO extends PageQueryParams {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  /** Hanya artikel yang membahas kampus ini. */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  readonly campus?: string;
}
