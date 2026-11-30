import { Prisma, PrismaClient } from "../generated/prisma/client";

// Kunci advisory PostgreSQL berlingkup transaksi: hanya satu proses (instance API)
// yang menjalankan pekerjaan berkala pada satu waktu. Yang lain melewatinya.
// Kunci dilepas otomatis saat transaksi selesai atau koneksi putus, jadi proses
// yang mati di tengah jalan tidak meninggalkan kunci menggantung.
//
// Transaksi hanya memegang kunci; pekerjaannya memakai koneksi lain dari pool.
export async function withAdvisoryLock<T>(
  prisma: Pick<PrismaClient, "$transaction">,
  key: number,
  work: () => Promise<T>,
  timeoutMs = 120_000,
): Promise<{ ran: true; result: T } | { ran: false }> {
  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const rows = await tx.$queryRaw<
        { locked: boolean }[]
      >`SELECT pg_try_advisory_xact_lock(${key}::bigint) AS locked`;
      if (!rows[0]?.locked) return { ran: false as const };
      return { ran: true as const, result: await work() };
    },
    { timeout: timeoutMs, maxWait: 5_000 },
  );
}
