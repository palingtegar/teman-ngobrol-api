// Mengubah db/wilayah.sql (cahyadsn/wilayah, MIT, Kepmendagri No 300.2.2-2138
// Tahun 2025) menjadi prisma/seed/data/wilayah.json untuk seed:addressing.
//
//   node scripts/build-wilayah.mjs <path/ke/wilayah.sql>
//
// Berkas SQL dibaca sebagai teks dan tidak dijalankan. Nama dengan tanda
// petik ditulis `''` di SQL (mis. "Pasi Kuala Ba''u", 437 baris) dan diubah
// kembali menjadi `'`. Keluaran: { provinces, cities, districts, subdistricts }
// berisi pasangan [kode, nama]. Skrip berhenti kalau ada kode ganda, induk
// yang hilang, atau jumlah baris tidak cocok dengan jumlah tuple di SQL.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const input = process.argv[2];
if (!input) {
  console.error("Pemakaian: node scripts/build-wilayah.mjs <wilayah.sql>");
  process.exit(1);
}
const out = resolve("prisma/seed/data/wilayah.json");

const sql = readFileSync(resolve(input), "utf8");
const TUPLE = /\('((?:[^'\\]|\\.|'')*)','((?:[^'\\]|\\.|'')*)'\)/g;
const unescape = (s) => s.replace(/''/g, "'").replace(/\\'/g, "'");

const rows = [];
for (const m of sql.matchAll(TUPLE)) rows.push([m[1], unescape(m[2])]);

// Pemeriksaan jumlah: setiap baris data diawali "('" dan ditutup "')".
const expected = (sql.match(/^\s*\('/gm) ?? []).length;
const levels = { provinces: [], cities: [], districts: [], subdistricts: [] };
const keys = ["provinces", "cities", "districts", "subdistricts"];
const seen = new Set();
for (const [kode, nama] of rows) {
  const parts = kode.split(".");
  if (parts.length < 1 || parts.length > 4) throw new Error(`Kode tak dikenal: ${kode}`);
  if (seen.has(kode)) throw new Error(`Kode ganda: ${kode}`);
  if (nama.length === 0 || nama.length > 100) throw new Error(`Nama tak valid: ${kode}`);
  seen.add(kode);
  levels[keys[parts.length - 1]].push([kode, nama]);
}
for (const [kode] of rows) {
  const parts = kode.split(".");
  if (parts.length > 1 && !seen.has(parts.slice(0, -1).join("."))) {
    throw new Error(`Induk hilang untuk ${kode}`);
  }
}
if (expected && expected !== rows.length) {
  throw new Error(`Jumlah baris ${rows.length} tidak sama dengan jumlah tuple ${expected}`);
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(levels));
console.log(
  `Ditulis ${out}: ${levels.provinces.length} provinsi, ${levels.cities.length} kab/kota, ` +
    `${levels.districts.length} kecamatan, ${levels.subdistricts.length} kelurahan/desa ` +
    `(${rows.length} baris)`,
);
