import { execSync } from "child_process";
import "reflect-metadata";
import prisma from "../src/prisma";

// Setup integrasi MENGOSONGKAN semua tabel sebelum setiap tes. Tolak berjalan bila
// DATABASE_URL tidak jelas menunjuk database tes (nama memuat "test", atau container
// postgres_testing di port 7654), supaya salah konfigurasi tidak menghapus data dev.
function assertTestDatabase(): void {
  const raw = process.env.DATABASE_URL ?? "";
  let name = "";
  let port = "";
  try {
    const u = new URL(raw);
    name = decodeURIComponent(u.pathname.slice(1));
    port = u.port;
  } catch {
    throw new Error("DATABASE_URL tidak valid; tes integrasi dibatalkan.");
  }
  if (!/test/i.test(name) && port !== "7654") {
    throw new Error(
      `Tes integrasi dibatalkan: database "${name}" bukan database tes. ` +
        "Setup ini mengosongkan semua tabel. Pakai DB bernama *test* lewat " +
        ".env.test.local (lihat .env.test) atau container postgres_testing.",
    );
  }
}

// Skema dari migrasi (bukan `db push`) supaya tes melihat skema yang sama dengan
// production, termasuk SQL mentah (unique parsial pembayaran PENDING dan CHECK).
// `migrate deploy` hanya menerapkan migrasi yang belum ada, tidak menghapus apa pun.
// DB lama yang dibuat dengan `db push` ditolak deploy (P3005): jatuh ke `db push`
// seperti dulu; tes yang bergantung pada SQL mentah akan gagal dengan pesan jelas
// sampai DB tes dibuat ulang dari kosong.
function prepareSchema(): void {
  try {
    execSync("npx prisma migrate deploy", { stdio: "pipe" });
  } catch {
    // eslint-disable-next-line no-console
    console.warn(
      "[test setup] migrate deploy gagal; memakai `db push`. Buat ulang DB tes dari kosong agar constraint SQL mentah ikut.",
    );
    execSync("npx prisma db push", { stdio: "pipe" });
  }
}

if (process.env.TEST_TYPE === "integration") {
  // Dijalankan saat file setup dimuat, SEBELUM hook apa pun terdaftar: salah
  // konfigurasi menggagalkan seluruh suite tanpa sempat mengosongkan tabel.
  assertTestDatabase();

  beforeAll(() => {
    prepareSchema();
  });

  beforeEach(async () => {
    assertTestDatabase(); // lapis kedua tepat sebelum TRUNCATE
    await prisma.$executeRaw`
      DO $$ 
      DECLARE
          r RECORD;
      BEGIN
          -- Loop over all tables in the public schema and truncate them
          -- _prisma_migrations tetap: isinya riwayat migrasi, bukan data tes.
          FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations') LOOP
              EXECUTE 'TRUNCATE TABLE public.' || r.tablename || ' CASCADE';
          END LOOP;
      END $$;
    `;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });
}
