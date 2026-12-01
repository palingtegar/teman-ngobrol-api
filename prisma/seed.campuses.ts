/**
 * Seed awal master data kampus (showcase logo per benua di landing).
 *
 *   npm run seed:campuses
 *
 * Idempoten: setiap kampus di-upsert berdasarkan `slug`. Logo awal memakai aset
 * web `teman-ngobrol-web/public/images/universities/`; pindahkan ke Cloudinary
 * dengan `npm run campuses:upload-logos`.
 */
import "dotenv/config";
import { Continent } from "../src/generated/prisma/client";
import prisma from "../src/prisma";

interface SeedCampus {
  slug: string;
  name: string;
  shortName?: string;
  logoFile: string;
  logoWide?: boolean;
  countryCode: string;
  continent: Continent;
  city: string;
  websiteUrl: string;
}

const CAMPUSES: SeedCampus[] = [
  // North America
  {
    slug: "harvard",
    name: "Harvard University",
    logoFile: "harvard.svg",
    countryCode: "US",
    continent: Continent.NORTH_AMERICA,
    city: "Cambridge, MA",
    websiteUrl: "https://www.harvard.edu",
  },
  {
    slug: "mit",
    name: "Massachusetts Institute of Technology",
    shortName: "MIT",
    logoFile: "mit.svg",
    logoWide: true,
    countryCode: "US",
    continent: Continent.NORTH_AMERICA,
    city: "Cambridge, MA",
    websiteUrl: "https://www.mit.edu",
  },
  {
    slug: "stanford",
    name: "Stanford University",
    logoFile: "stanford.svg",
    countryCode: "US",
    continent: Continent.NORTH_AMERICA,
    city: "Stanford, CA",
    websiteUrl: "https://www.stanford.edu",
  },
  // Europe
  {
    slug: "oxford",
    name: "University of Oxford",
    logoFile: "oxford.svg",
    countryCode: "GB",
    continent: Continent.EUROPE,
    city: "Oxford",
    websiteUrl: "https://www.ox.ac.uk",
  },
  {
    slug: "cambridge",
    name: "University of Cambridge",
    logoFile: "cambridge.svg",
    countryCode: "GB",
    continent: Continent.EUROPE,
    city: "Cambridge",
    websiteUrl: "https://www.cam.ac.uk",
  },
  {
    slug: "eth-zurich",
    name: "ETH Zurich",
    logoFile: "eth-zurich.svg",
    logoWide: true,
    countryCode: "CH",
    continent: Continent.EUROPE,
    city: "Zurich",
    websiteUrl: "https://ethz.ch",
  },
  // Asia
  {
    slug: "nus",
    name: "National University of Singapore",
    shortName: "NUS Singapore",
    logoFile: "nus.svg",
    countryCode: "SG",
    continent: Continent.ASIA,
    city: "Singapore",
    websiteUrl: "https://nus.edu.sg",
  },
  {
    slug: "utokyo",
    name: "The University of Tokyo",
    shortName: "University of Tokyo",
    logoFile: "utokyo.svg",
    logoWide: true,
    countryCode: "JP",
    continent: Continent.ASIA,
    city: "Tokyo",
    websiteUrl: "https://www.u-tokyo.ac.jp",
  },
  {
    slug: "snu",
    name: "Seoul National University",
    shortName: "Seoul National Univ.",
    logoFile: "snu.svg",
    logoWide: true,
    countryCode: "KR",
    continent: Continent.ASIA,
    city: "Seoul",
    websiteUrl: "https://www.snu.ac.kr",
  },
  // Oceania
  {
    slug: "melbourne",
    name: "The University of Melbourne",
    shortName: "Univ. of Melbourne",
    logoFile: "melbourne.svg",
    countryCode: "AU",
    continent: Continent.OCEANIA,
    city: "Melbourne",
    websiteUrl: "https://www.unimelb.edu.au",
  },
  {
    slug: "anu",
    name: "Australian National University",
    shortName: "Australian National Univ.",
    logoFile: "anu.svg",
    countryCode: "AU",
    continent: Continent.OCEANIA,
    city: "Canberra",
    websiteUrl: "https://www.anu.edu.au",
  },
  // Africa
  {
    slug: "cairo",
    name: "Cairo University",
    logoFile: "cairo.png",
    countryCode: "EG",
    continent: Continent.AFRICA,
    city: "Giza",
    websiteUrl: "https://cu.edu.eg",
  },
];

async function main() {
  // `order` = posisi dalam benua, mengikuti urutan daftar di atas.
  const positions = new Map<Continent, number>();

  for (const c of CAMPUSES) {
    const order = positions.get(c.continent) ?? 0;
    positions.set(c.continent, order + 1);

    const data = {
      name: c.name,
      shortName: c.shortName ?? null,
      logoUrl: `/images/universities/${c.logoFile}`,
      logoWide: c.logoWide ?? false,
      countryCode: c.countryCode,
      continent: c.continent,
      city: c.city,
      websiteUrl: c.websiteUrl,
      order,
    };
    // logoUrl hanya diisi saat create: seed ulang tidak menimpa URL Cloudinary
    // hasil `npm run campuses:upload-logos` atau upload dari dashboard.
    const { logoUrl, ...rest } = data;
    await prisma.campus.upsert({
      where: { slug: c.slug },
      create: { slug: c.slug, logoUrl, ...rest },
      update: rest,
    });
  }

  console.log(`Seed kampus selesai: ${CAMPUSES.length} kampus.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
