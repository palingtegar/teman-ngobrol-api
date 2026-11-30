import { PaginationMeta, PaginationResponse } from "./types";

export class PaginationService {
  /**
   * Satu pintu untuk semua daftar berhalaman: menghitung `skip`/`take`, menjalankan
   * query data dan hitungan secara paralel, lalu membentuk `{ data, meta }`.
   * `all: true` mengambil semua baris (meta: satu halaman penuh).
   */
  public async paginate<T>(
    params: { page: number; take: number; all?: boolean },
    findMany: (range: { skip?: number; take?: number }) => Promise<T[]>,
    count: () => Promise<number>,
  ): Promise<PaginationResponse<T>> {
    const { page, take, all = false } = params;
    const range = all ? {} : { skip: (page - 1) * take, take };
    const [data, total] = await Promise.all([findMany(range), count()]);
    return {
      data,
      meta: this.generateMeta({
        page: all ? 1 : page,
        take: all ? Math.max(total, 1) : take,
        count: total,
      }),
    };
  }

  public generateMeta({
    page,
    take,
    count,
  }: {
    page: number;
    take: number;
    count: number;
  }): PaginationMeta {
    let hasNext = false;
    let hasPrevious = false;

    if (count > take * page) {
      hasNext = true;
    }

    const isFirstPage = page === 1;
    const hasItemOnPreviousPage =
      (page - 1) * take <= count || (page - 1) * take - (count + take) < 0;

    if (!isFirstPage && hasItemOnPreviousPage) {
      hasPrevious = true;
    }

    // take bisa 0 kalau caller salah kirim — hindari Math.ceil(x/0) jadi
    // Infinity/NaN, hasil kosong tetap dianggap 1 halaman (bukan 0).
    const totalPages = take > 0 ? Math.max(1, Math.ceil(count / take)) : 1;

    return {
      hasNext,
      hasPrevious,
      page,
      perPage: take,
      total: count,
      totalPages,
    };
  }
}
