import { Prisma } from "../../generated/prisma/client";
import { injectable } from "tsyringe";
import { ApiError } from "../../utils/api-error";
import { PrismaService } from "../prisma/prisma.service";
import { GetCitiesDTO } from "./dto/get-cities.dto";
import { GetDistrictsDTO } from "./dto/get-districts.dto";
import { GetProvincesDTO } from "./dto/get-provinces.dto";
import { GetSubdistrictsDTO } from "./dto/get-subdistricts.dto";
import { ResolveRegionDTO } from "./dto/resolve-region.dto";

/**
 * Nama wilayah dinormalkan untuk dicocokkan: huruf kecil, tanpa awalan jenis wilayah
 * ("Provinsi", "Kota", "Kabupaten", "Kecamatan", "Kelurahan", "Desa"), tanda baca jadi spasi.
 */
export const normalizeRegion = (raw: string): string => {
  let s = raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  s = s.replace(
    /^(provinsi|prov|kota administrasi|kota adm|kabupaten administrasi|kabupaten|kab|kota|kecamatan|kec|distrik|kelurahan|kel|desa|ds)\s+/,
    "",
  );
  const alias: Record<string, string> = {
    "dki jakarta": "daerah khusus ibukota jakarta",
    "special capital region of jakarta": "daerah khusus ibukota jakarta",
    jakarta: "daerah khusus ibukota jakarta",
    "di yogyakarta": "daerah istimewa yogyakarta",
    "special region of yogyakarta": "daerah istimewa yogyakarta",
    yogyakarta: "daerah istimewa yogyakarta",
  };
  return alias[s] ?? s;
};

/** Jenis kab/kota dari awalan nama luar; null bila tidak disebut. */
const cityTypeOf = (raw: string): "KOTA" | "KABUPATEN" | null => {
  const s = raw.toLowerCase().trim();
  if (/^(kabupaten|kab\.?)\s/.test(s)) return "KABUPATEN";
  if (/^kota\s/.test(s)) return "KOTA";
  return null;
};

const candidates = (v?: string) =>
  (v ?? "")
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);

/** Bentuk tanpa spasi: "Lebak Gede" dan "Lebakgede" dianggap sama. */
const compact = (s: string) => normalizeRegion(s).replace(/ /g, "");

/**
 * Satu baris yang namanya cocok setelah dinormalkan (persis dulu, lalu tanpa spasi);
 * lebih dari satu = tidak pasti.
 */
const pickOne = <T extends { name: string }>(rows: T[], names: string[]) => {
  for (const match of [normalizeRegion, compact]) {
    for (const n of names) {
      const key = match(n);
      if (!key) continue;
      const hit = rows.filter((r) => match(r.name) === key);
      if (hit.length === 1) return hit[0];
    }
  }
  return null;
};

// Hierarki wilayah untuk dropdown berantai: provinsi, kab/kota, kecamatan,
// kelurahan/desa. Tiap level tanpa paginasi (kelurahan terbanyak per kecamatan
// puluhan baris); urut nama.
const nameFilter = (search?: string): { name?: Prisma.StringFilter } =>
  search ? { name: { contains: search, mode: "insensitive" } } : {};

@injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

  getProvinces = async (dto: GetProvincesDTO) =>
    this.prisma.province.findMany({
      where: nameFilter(dto.search),
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    });

  getCities = async (dto: GetCitiesDTO) => {
    const province = await this.prisma.province.findUnique({
      where: { id: dto.provinceId },
      select: { id: true },
    });
    if (!province) throw new ApiError("geo.provinceNotFound", 404);

    return this.prisma.city.findMany({
      where: { provinceId: dto.provinceId, ...nameFilter(dto.search) },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true, type: true },
    });
  };

  getDistricts = async (dto: GetDistrictsDTO) => {
    const city = await this.prisma.city.findUnique({
      where: { id: dto.cityId },
      select: { id: true },
    });
    if (!city) throw new ApiError("geo.cityNotFound", 404);

    return this.prisma.district.findMany({
      where: { cityId: dto.cityId, ...nameFilter(dto.search) },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    });
  };

  getSubdistricts = async (dto: GetSubdistrictsDTO) => {
    const district = await this.prisma.district.findUnique({
      where: { id: dto.districtId },
      select: { id: true },
    });
    if (!district) throw new ApiError("geo.districtNotFound", 404);

    return this.prisma.subdistrict.findMany({
      where: { districtId: dto.districtId, ...nameFilter(dto.search) },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    });
  };

  /**
   * Cocokkan nama wilayah luar ke rantai kita, berhenti di tingkat pertama yang tidak
   * pasti. Hasil hanya pengisi awal form; pengguna tetap bisa mengubah.
   */
  resolveRegion = async (dto: ResolveRegionDTO) => {
    const out = {
      provinceId: null as number | null,
      cityId: null as number | null,
      districtId: null as number | null,
      subdistrictId: null as number | null,
    };
    if (!dto.province) return out;
    const province = pickOne(
      await this.prisma.province.findMany({ select: { id: true, name: true } }),
      [dto.province],
    );
    if (!province) return out;
    out.provinceId = province.id;

    if (!dto.city) return out;
    const type = cityTypeOf(dto.city);
    const cities = await this.prisma.city.findMany({
      where: { provinceId: province.id, ...(type && { type }) },
      select: { id: true, name: true },
    });
    const city = pickOne(cities, [dto.city]);
    if (!city) return out;
    out.cityId = city.id;

    const districtNames = candidates(dto.district);
    if (!districtNames.length) return out;
    const district = pickOne(
      await this.prisma.district.findMany({
        where: { cityId: city.id },
        select: { id: true, name: true },
      }),
      districtNames,
    );
    if (!district) return out;
    out.districtId = district.id;

    const subNames = candidates(dto.subdistrict);
    if (!subNames.length) return out;
    const sub = pickOne(
      await this.prisma.subdistrict.findMany({
        where: { districtId: district.id },
        select: { id: true, name: true },
      }),
      subNames,
    );
    if (sub) out.subdistrictId = sub.id;
    return out;
  };
}
