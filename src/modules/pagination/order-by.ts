import { SortOrder } from "./types";

type Direction = "asc" | "desc";
type Factory<T> = (dir: Direction) => T;

/**
 * Membentuk `orderBy` dari daftar putih kolom urut.
 *
 * - `columns` memetakan nama yang boleh dipakai klien ke fragmen `orderBy` Prisma.
 * - Selalu ditambah `tieBreaker` (biasanya `{ id }`) supaya urutan stabil: tanpa
 *   itu, baris dengan nilai urut sama bisa muncul di dua halaman atau hilang.
 */
export function buildOrderBy<T>(
  columns: Record<string, Factory<T>>,
  sortBy: string,
  sortOrder: SortOrder | Direction,
  tieBreaker: Factory<T>,
  fallback: string,
): T[] {
  const dir: Direction = sortOrder === SortOrder.ASC ? "asc" : "desc";
  const column = columns[sortBy] ?? columns[fallback];
  return [column(dir), tieBreaker(dir)];
}
