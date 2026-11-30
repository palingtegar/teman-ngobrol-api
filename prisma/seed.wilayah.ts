/**
 * Mengisi tabel wilayah (provinces, cities, districts, subdistricts) dari
 * prisma/seed/data/wilayah.json.
 *
 *   npm run seed:wilayah
 *
 * Data dibangun ulang lewat scripts/build-wilayah.mjs dari db/wilayah.sql
 * (cahyadsn/wilayah, MIT). Idempoten: `createMany` + `skipDuplicates` pada
 * kolom `code` yang unik, jadi baris yang sudah ada tidak disentuh. Perubahan
 * nama di sumber tidak ikut tertimpa (ubah manual lewat migrasi data bila perlu).
 * Penulisan per level (bukan upsert per baris): sekitar 92 ribu baris selesai
 * dalam hitungan detik.
 */
import "dotenv/config";
import { CityType } from "../src/generated/prisma/client";
import prisma from "../src/prisma";
import data from "./seed/data/wilayah.json";

type Pair = [string, string];
const wilayah = data as {
  provinces: Pair[];
  cities: Pair[];
  districts: Pair[];
  subdistricts: Pair[];
};

const CHUNK = 5000;

async function insertChunked<T>(
  rows: T[],
  write: (chunk: T[]) => Promise<{ count: number }>,
): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    inserted += (await write(rows.slice(i, i + CHUNK))).count;
  }
  return inserted;
}

// Nama kab/kota di sumber memuat awalan; disimpan tanpa awalan + jenis. DKI
// Jakarta memakai awalan kedua ("Kota Administrasi Jakarta Pusat",
// "Kabupaten Administrasi Kepulauan Seribu"); "Administrasi" ikut dibuang
// supaya yang tampil di dropdown "Jakarta Pusat".
function parseCity(nama: string): { name: string; type: CityType } {
  let type: CityType = CityType.KABUPATEN;
  let name = nama;
  if (name.startsWith("Kota ")) {
    type = CityType.KOTA;
    name = name.slice(5);
  } else if (name.startsWith("Kabupaten ")) {
    name = name.slice(10);
  }
  // Tanpa awalan di data saat ini; jatuh ke kabupaten agar seed tidak berhenti.
  return { name: name.replace(/^Administrasi /, ""), type };
}

async function idByCode(
  table: "province" | "city" | "district",
): Promise<Map<string, number>> {
  const rows = (await (
    prisma[table] as unknown as {
      findMany: (a: object) => Promise<{ id: number; code: string }[]>;
    }
  ).findMany({ select: { id: true, code: true } })) as {
    id: number;
    code: string;
  }[];
  return new Map(rows.map((r) => [r.code, r.id]));
}

async function main() {
  const started = Date.now();

  const provinces = await prisma.province.createMany({
    data: wilayah.provinces.map(([code, name]) => ({ code, name })),
    skipDuplicates: true,
  });
  const provinceId = await idByCode("province");

  const cities = await insertChunked(wilayah.cities, (chunk) =>
    prisma.city.createMany({
      data: chunk.map(([code, nama]) => ({
        code,
        provinceId: must(provinceId, code.split(".")[0], code),
        ...parseCity(nama),
      })),
      skipDuplicates: true,
    }),
  );
  const cityId = await idByCode("city");

  const districts = await insertChunked(wilayah.districts, (chunk) =>
    prisma.district.createMany({
      data: chunk.map(([code, name]) => ({
        code,
        name,
        cityId: must(cityId, code.split(".").slice(0, 2).join("."), code),
      })),
      skipDuplicates: true,
    }),
  );
  const districtId = await idByCode("district");

  const subdistricts = await insertChunked(wilayah.subdistricts, (chunk) =>
    prisma.subdistrict.createMany({
      data: chunk.map(([code, name]) => ({
        code,
        name,
        districtId: must(
          districtId,
          code.split(".").slice(0, 3).join("."),
          code,
        ),
      })),
      skipDuplicates: true,
    }),
  );

  console.log(
    `Wilayah baru: ${provinces.count} provinsi, ${cities} kab/kota, ${districts} kecamatan, ` +
      `${subdistricts} kelurahan/desa (${((Date.now() - started) / 1000).toFixed(1)} dtk)`,
  );
}

function must(map: Map<string, number>, key: string, child: string): number {
  const id = map.get(key);
  if (id === undefined) throw new Error(`Induk ${key} untuk ${child} tidak ada`);
  return id;
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
