import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { ProductType } from "../../../generated/prisma/client";
import { PageQueryParams } from "../../pagination/dto/pagination.dto";

export const CATEGORY_STATUSES = ["all", "active", "inactive"] as const;
export const CATEGORY_SORTABLE_FIELDS = ["order", "name", "createdAt"] as const;
/** `SHARED` = kategori tanpa jenis (dipakai semua jenis produk). */
export const CATEGORY_SCOPES = [
  ...Object.values(ProductType),
  "SHARED",
] as const;

/**
 * Master data kategori untuk admin: kategori induk (dipaginasi) beserta
 * subkategorinya. Pencarian & status mencocokkan induk atau salah satu anaknya.
 */
export class GetAdminCategoriesDTO extends PageQueryParams {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @IsOptional()
  @IsIn(CATEGORY_SCOPES)
  readonly productType?: (typeof CATEGORY_SCOPES)[number];

  @IsOptional()
  @IsIn(CATEGORY_STATUSES)
  readonly status: (typeof CATEGORY_STATUSES)[number] = "all";

  @IsOptional()
  @IsIn(CATEGORY_SORTABLE_FIELDS)
  readonly sortBy: (typeof CATEGORY_SORTABLE_FIELDS)[number] = "order";
}
