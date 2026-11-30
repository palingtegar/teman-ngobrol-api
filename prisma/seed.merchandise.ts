/**
 * Seed awal katalog Merchandise (Product type MERCH + Category tree M2M + ProductVariant).
 *
 *   npm run seed:merch
 *
 * Idempoten: setiap produk di-upsert berdasarkan `slug`, dan varian berdasarkan `sku`.
 */
import "dotenv/config";
import {
  ProductStatus,
  ProductType,
} from "../src/generated/prisma/client";
import prisma from "../src/prisma";

interface SeedCategory {
  slug: string;
  name: string;
  parentSlug?: string;
  order: number;
}

const MERCH_CATEGORIES: SeedCategory[] = [
  // Parent categories
  { slug: "community-merch", name: "Community Merch", order: 0 },
  { slug: "limited-campus", name: "Limited Campus Drop", order: 1 },
  // Child categories under Community Merch
  { slug: "pin", name: "Pin", parentSlug: "community-merch", order: 0 },
  { slug: "kaos", name: "Kaos", parentSlug: "community-merch", order: 1 },
  { slug: "jacket", name: "Jacket", parentSlug: "community-merch", order: 2 },
  {
    slug: "aksesoris",
    name: "Aksesoris",
    parentSlug: "community-merch",
    order: 3,
  },
  // Child categories under Limited Campus Drop
  {
    slug: "oxford-edition",
    name: "Oxford Edition",
    parentSlug: "limited-campus",
    order: 0,
  },
  {
    slug: "cambridge-edition",
    name: "Cambridge Edition",
    parentSlug: "limited-campus",
    order: 1,
  },
  {
    slug: "global-scholars",
    name: "Global Scholars",
    parentSlug: "limited-campus",
    order: 2,
  },
];

interface SeedMerch {
  slug: string;
  categorySlugs: string[];
  isFeatured?: boolean;
  title: string;
  summary: string;
  description: string;
  thumbnailUrl: string;
  variants: Array<{
    sku: string;
    name: string;
    price: number;
    stock: number;
    soldCount: number;
    weightGram: number;
    isDefault: boolean;
    order: number;
  }>;
}

const MERCH_ITEMS: SeedMerch[] = [
  {
    slug: "oxford-varsity-jacket-batch-01",
    categorySlugs: ["limited-campus", "oxford-edition", "jacket"],
    isFeatured: true,
    title: "Teman Ngobrol × Oxford Study Varsity Jacket (Batch #01)",
    summary:
      "Varsity jacket heavyweight bernomor seri dengan bordir chenille 'TN' dan aksen arsip Universitas Oxford — edisi terbatas 50 pcs.",
    description: [
      "Cotton fleece 360gsm premium dengan furing quilted hangat",
      "Bordir chenille timbul di dada & emblem woven bernomor seri",
      "Kancing snap matte warna terracotta + saku dalam fungsional",
      "Bonus kartu koleksi edisi batch #01 & sticker pack kampus",
    ].join("\n"),
    thumbnailUrl: "/images/universities/oxford.svg",
    variants: [
      {
        sku: "MRCH-OXF-VAR-M",
        name: "Size M — Espresso / Cream",
        price: 449000,
        stock: 20,
        soldCount: 15,
        weightGram: 750,
        isDefault: true,
        order: 0,
      },
      {
        sku: "MRCH-OXF-VAR-L",
        name: "Size L — Espresso / Cream",
        price: 449000,
        stock: 20,
        soldCount: 17,
        weightGram: 780,
        isDefault: false,
        order: 1,
      },
      {
        sku: "MRCH-OXF-VAR-XL",
        name: "Size XL — Espresso / Cream",
        price: 469000,
        stock: 10,
        soldCount: 6,
        weightGram: 820,
        isDefault: false,
        order: 2,
      },
    ],
  },
  {
    slug: "global-scholars-enamel-pin-set",
    categorySlugs: ["limited-campus", "global-scholars", "pin"],
    title: "Global Scholars Enamel Pin Set (4 Pcs)",
    summary:
      "Satu set 4 pin enamel keras bertema perjalanan studi lanjut: kompas, topi wisuda, cangkir kopi diskusi, dan emblem Teman Ngobrol.",
    description: [
      "Hard enamel 1.8mm dengan lapisan gold-plated halus",
      "Dilengkapi rubber clutch anti-lepas untuk tas & jaket",
      "Dikemas di backing card kertas daur ulang bertanda nomor batch",
    ].join("\n"),
    thumbnailUrl: "/images/states/success.png",
    variants: [
      {
        sku: "MRCH-GS-PIN-SET",
        name: "Complete Set (4 Pcs) — Terracotta & Gold",
        price: 119000,
        stock: 60,
        soldCount: 41,
        weightGram: 120,
        isDefault: true,
        order: 0,
      },
    ],
  },
  {
    slug: "cambridge-heavyweight-hoodie",
    categorySlugs: ["limited-campus", "cambridge-edition", "jacket"],
    title: "Cambridge Late-Night Study Heavyweight Hoodie",
    summary:
      "Hoodie boxy-fit berbahan katun tebal 380gsm buat nemenin lembur nulis esai dan persiapan IELTS dengan nyaman.",
    description: [
      "Heavyweight cotton fleece 380gsm, lembut di dalam",
      "Potongan boxy santai dengan tudung double-layer",
      "Sablon puff-ink halus bertema arsip perpustakaan Cambridge",
    ].join("\n"),
    thumbnailUrl: "/images/universities/cambridge.svg",
    variants: [
      {
        sku: "MRCH-CAM-HOD-M",
        name: "Size M — Warm Sand",
        price: 349000,
        stock: 15,
        soldCount: 11,
        weightGram: 680,
        isDefault: true,
        order: 0,
      },
      {
        sku: "MRCH-CAM-HOD-L",
        name: "Size L — Warm Sand",
        price: 349000,
        stock: 20,
        soldCount: 14,
        weightGram: 710,
        isDefault: false,
        order: 1,
      },
      {
        sku: "MRCH-CAM-HOD-XL",
        name: "Size XL — Warm Espresso",
        price: 359000,
        stock: 10,
        soldCount: 7,
        weightGram: 740,
        isDefault: false,
        order: 2,
      },
    ],
  },
  {
    slug: "teman-ngobrol-daily-tee-cream",
    categorySlugs: ["community-merch", "kaos"],
    title: "Teman Ngobrol Daily Editorial Tee — Warm Cream",
    summary:
      "Kaos harian cotton combed 24s dengan tipografi brush 'teman ngobrol.' di dada dan ilustrasi doodle obrolan di punggung.",
    description: [
      "100% Cotton Combed 24s adem dan tidak menerawang",
      "Sablon plastisol doff tahan cuci berkali-kali",
      "Unisex relaxed fit, cocok dipakai ke kampus atau meetup offline",
    ].join("\n"),
    thumbnailUrl: "/images/auth/auth-left.png",
    variants: [
      {
        sku: "MRCH-TEE-CRM-S",
        name: "Size S — Warm Cream",
        price: 149000,
        stock: 25,
        soldCount: 14,
        weightGram: 240,
        isDefault: false,
        order: 0,
      },
      {
        sku: "MRCH-TEE-CRM-M",
        name: "Size M — Warm Cream",
        price: 149000,
        stock: 40,
        soldCount: 28,
        weightGram: 250,
        isDefault: true,
        order: 1,
      },
      {
        sku: "MRCH-TEE-CRM-L",
        name: "Size L — Warm Cream",
        price: 149000,
        stock: 40,
        soldCount: 22,
        weightGram: 260,
        isDefault: false,
        order: 2,
      },
      {
        sku: "MRCH-TEE-CRM-XL",
        name: "Size XL — Espresso",
        price: 159000,
        stock: 20,
        soldCount: 9,
        weightGram: 280,
        isDefault: false,
        order: 3,
      },
    ],
  },
  {
    slug: "english-monday-coach-jacket",
    categorySlugs: ["community-merch", "jacket"],
    title: "English Monday Community Coach Jacket",
    summary:
      "Coach jacket ringan water-repellent untuk aktivitas harian, naik motor ke kampus, hingga nongkrong sesi offline.",
    description: [
      "Bahan taslan milky water-repellent dengan furing katun adem",
      "Saku kanan-kiri + tali serut di bagian bawah",
      "Aksen emblem 'English Monday Club' di lengan kiri",
    ].join("\n"),
    thumbnailUrl: "/images/auth/auth-right.png",
    variants: [
      {
        sku: "MRCH-CCH-JKT-M",
        name: "Size M — Terracotta",
        price: 279000,
        stock: 20,
        soldCount: 11,
        weightGram: 420,
        isDefault: true,
        order: 0,
      },
      {
        sku: "MRCH-CCH-JKT-L",
        name: "Size L — Espresso",
        price: 279000,
        stock: 25,
        soldCount: 16,
        weightGram: 440,
        isDefault: false,
        order: 1,
      },
    ],
  },
  {
    slug: "canvas-study-tote-bag",
    categorySlugs: ["community-merch", "aksesoris"],
    title: "Canvas Study Tote Bag — Muat Laptop 15\"",
    summary:
      "Tote bag kanvas tebal 12oz dengan kompartemen botol minum dan ritsleting utama — teman setia ke perpustakaan dan kafe.",
    description: [
      "Kanvas natural 12oz kuat dengan jahitan bartack di tali",
      "Dilengkapi resleting atas, saku dalam, dan slot tumbler",
      "Muat laptop hingga 15 inci + buku catatan A4",
    ].join("\n"),
    thumbnailUrl: "/images/states/loading.png",
    variants: [
      {
        sku: "MRCH-TOTE-CRM",
        name: "All Size — Natural Cream",
        price: 129000,
        stock: 50,
        soldCount: 31,
        weightGram: 320,
        isDefault: true,
        order: 0,
      },
      {
        sku: "MRCH-TOTE-ESP",
        name: "All Size — Warm Espresso",
        price: 129000,
        stock: 35,
        soldCount: 19,
        weightGram: 320,
        isDefault: false,
        order: 1,
      },
    ],
  },
  {
    slug: "enamel-pin-teman-ngobrol-logo",
    categorySlugs: ["community-merch", "pin"],
    title: "Official Enamel Pin — Logo Brush Teman Ngobrol",
    summary:
      "Pin enamel ikonik bertuliskan logo brush 'teman ngobrol.' warna Terracotta untuk mempermanis tote bag atau lanyard.",
    description: [
      "Ukuran 3.2cm × 2.4cm, finishing matte enamel halus",
      "Pengunci karet kuat tidak merusak kain",
    ].join("\n"),
    thumbnailUrl: "/images/states/empty.png",
    variants: [
      {
        sku: "MRCH-PIN-LOGO-TER",
        name: "Single Pin — Terracotta",
        price: 39000,
        stock: 100,
        soldCount: 64,
        weightGram: 40,
        isDefault: true,
        order: 0,
      },
    ],
  },
  {
    slug: "doodle-sticker-pack-vol-1",
    categorySlugs: ["community-merch", "aksesoris"],
    title: "Doodle Sticker Pack Vol. 1 (8 Pcs Vinyl Waterproof)",
    summary:
      "8 stiker vinyl kiss-cut anti-air bergambar karakter doodle Teman Ngobrol, kopi, buku, dan quotes penyemangat studi lanjut.",
    description: [
      "Vinyl matte laminasi doff tahan air & gores",
      "Cocok untuk laptop, tumbler, dan jurnal belajar",
      "Berisi 8 desain eksklusif ilustrator komunitas",
    ].join("\n"),
    thumbnailUrl: "/images/states/empty-search.png",
    variants: [
      {
        sku: "MRCH-STK-VOL1",
        name: "1 Pack (8 Pcs Vinyl)",
        price: 29000,
        stock: 120,
        soldCount: 73,
        weightGram: 35,
        isDefault: true,
        order: 0,
      },
    ],
  },
];

async function ensureCategories(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const cat of MERCH_CATEGORIES.filter((c) => !c.parentSlug)) {
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      create: {
        slug: cat.slug,
        name: cat.name,
        productType: ProductType.MERCH,
        parentId: null,
        order: cat.order,
        isActive: true,
      },
      update: {
        name: cat.name,
        productType: ProductType.MERCH,
        order: cat.order,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });
    map.set(cat.slug, row.id);
  }
  for (const cat of MERCH_CATEGORIES.filter((c) => c.parentSlug)) {
    const parentId = map.get(cat.parentSlug!) ?? null;
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      create: {
        slug: cat.slug,
        name: cat.name,
        productType: ProductType.MERCH,
        parentId,
        order: cat.order,
        isActive: true,
      },
      update: {
        name: cat.name,
        productType: ProductType.MERCH,
        parentId,
        order: cat.order,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });
    map.set(cat.slug, row.id);
  }
  return map;
}

async function main() {
  const categoryMap = await ensureCategories();

  for (const item of MERCH_ITEMS) {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.upsert({
        where: { slug: item.slug },
        create: {
          slug: item.slug,
          type: ProductType.MERCH,
          status: ProductStatus.PUBLISHED,
          isFeatured: Boolean(item.isFeatured),
          title: item.title,
          summary: item.summary,
          description: item.description,
          thumbnailUrl: item.thumbnailUrl,
          publishedAt: new Date("2026-11-22T00:00:00.000Z"),
        },
        update: {
          status: ProductStatus.PUBLISHED,
          isFeatured: Boolean(item.isFeatured),
          title: item.title,
          summary: item.summary,
          description: item.description,
          thumbnailUrl: item.thumbnailUrl,
          deletedAt: null,
        },
        select: { id: true },
      });

      await tx.productCategory.deleteMany({
        where: { productId: product.id },
      });
      const catIds = item.categorySlugs
        .map((slug) => categoryMap.get(slug))
        .filter((id): id is number => id !== undefined);
      if (catIds.length > 0) {
        await tx.productCategory.createMany({
          data: catIds.map((categoryId, idx) => ({
            productId: product.id,
            categoryId,
            isPrimary: idx === 0,
          })),
        });
      }

      for (const variant of item.variants) {
        await tx.productVariant.upsert({
          where: { sku: variant.sku },
          create: {
            productId: product.id,
            sku: variant.sku,
            name: variant.name,
            price: variant.price,
            stock: variant.stock,
            soldCount: variant.soldCount,
            weightGram: variant.weightGram,
            isDefault: variant.isDefault,
            isActive: true,
            order: variant.order,
          },
          update: {
            name: variant.name,
            price: variant.price,
            stock: variant.stock,
            weightGram: variant.weightGram,
            isDefault: variant.isDefault,
            isActive: true,
            order: variant.order,
            deletedAt: null,
          },
        });
      }
    });
  }

  console.log(
    `✅ Seed selesai: ${MERCH_ITEMS.length} merchandise siap di database.`,
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
