/**
 * Pindahkan logo kampus yang masih berupa path aset web (mis.
 * `/images/universities/mit.svg`) ke Cloudinary, lalu simpan URL-nya di
 * `Campus.logoUrl`.
 *
 *   npm run campuses:upload-logos
 *   CAMPUS_LOGO_DIR=/path/ke/public npm run campuses:upload-logos
 *
 * Butuh CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET di .env.
 * Idempoten: kampus yang logoUrl-nya sudah URL absolut dilewati; public_id
 * memakai slug kampus (overwrite) sehingga upload ulang tidak menggandakan aset.
 */
import "dotenv/config";
import { v2 as cloudinary } from "cloudinary";
import { existsSync } from "fs";
import path from "path";
import prisma from "../src/prisma";

const CLOUDINARY_FOLDER = "campuses";
// Default: folder public milik teman-ngobrol-web di sebelah repo API.
const LOGO_DIR =
  process.env.CAMPUS_LOGO_DIR ??
  path.resolve(__dirname, "../../teman-ngobrol-web/public");

async function main() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
    process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET)
    throw new Error(
      "CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, dan CLOUDINARY_API_SECRET wajib diisi di .env",
    );
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
  });

  const campuses = await prisma.campus.findMany({
    where: { deletedAt: null, logoUrl: { startsWith: "/" } },
    select: { id: true, slug: true, logoUrl: true },
    orderBy: { id: "asc" },
  });
  if (!campuses.length) {
    console.log("Semua logo kampus sudah memakai URL absolut.");
    return;
  }

  let uploaded = 0;
  for (const campus of campuses) {
    const file = path.join(LOGO_DIR, campus.logoUrl);
    if (!existsSync(file)) {
      console.warn(`Lewati ${campus.slug}: file ${file} tidak ditemukan`);
      continue;
    }
    const result = await cloudinary.uploader.upload(file, {
      folder: CLOUDINARY_FOLDER,
      public_id: campus.slug,
      overwrite: true,
      resource_type: "image",
    });
    await prisma.campus.update({
      where: { id: campus.id },
      data: { logoUrl: result.secure_url },
    });
    uploaded += 1;
    console.log(`${campus.slug} -> ${result.secure_url}`);
  }

  console.log(
    `Selesai: ${uploaded}/${campuses.length} logo dipindah ke Cloudinary.`,
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
