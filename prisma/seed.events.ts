/**
 * Seed awal katalog Event (Product type TICKET + EventDetail + EventSpeaker + EventAddress + ProductVariant).
 *
 *   npm run seed:events
 *
 * Idempoten: setiap event di-upsert berdasarkan `slug`. Event gratis memakai harga dasar
 * + Discount 100% (`target: TICKET`) sesuai konvensi skema `product.prisma`.
 */
import "dotenv/config";
import {
  DiscountTarget,
  DiscountType,
  EventFormat,
  ProductStatus,
  ProductType,
} from "../src/generated/prisma/client";
import prisma from "../src/prisma";

interface SeedVenue {
  venueName: string;
  label: string;
  street: string;
  notes?: string;
  postalCode?: string;
  mapsUrl?: string;
  latitude?: number;
  longitude?: number;
  isPrimary: boolean;
  order: number;
}

interface SeedCategory {
  slug: string;
  name: string;
  parentSlug?: string;
  order: number;
}

const EVENT_CATEGORIES: SeedCategory[] = [
  // Parent categories
  { slug: "beasiswa", name: "Beasiswa", order: 0 },
  { slug: "english-monday", name: "English Monday", order: 1 },
  { slug: "sma-unggulan", name: "SMA Unggulan", order: 2 },
  { slug: "bedah-esai", name: "Bedah Esai", order: 3 },
  { slug: "karier", name: "Karier", order: 4 },
  // Child categories (parent -> children)
  { slug: "lpdp", name: "LPDP", parentSlug: "beasiswa", order: 0 },
  { slug: "chevening", name: "Chevening", parentSlug: "beasiswa", order: 1 },
  {
    slug: "tech-internship",
    name: "Tech & Internship",
    parentSlug: "karier",
    order: 0,
  },
];

interface SeedEvent {
  slug: string;
  /** Daftar slug kategori (elemen pertama = isPrimary). */
  categorySlugs: string[];
  isFeatured?: boolean;
  title: string;
  summary: string;
  description: string;
  thumbnailUrl?: string;
  format: EventFormat;
  startAt: string;
  endAt: string;
  timezone: string;
  meetingUrl?: string;
  variants: Array<{
    sku: string;
    name: string;
    price: number;
    freeViaDiscount?: boolean;
    stock: number | null;
    soldCount: number;
    isDefault: boolean;
    order: number;
  }>;
  speakers: Array<{
    name: string;
    title: string;
    topic?: string;
    avatarUrl?: string;
    order: number;
  }>;
  venues?: SeedVenue[];
}

const EVENTS: SeedEvent[] = [
  {
    slug: "bedah-beasiswa-lpdp-chevening-2027",
    categorySlugs: ["beasiswa", "lpdp", "chevening", "bedah-esai"],
    isFeatured: true,
    title: "Bedah Beasiswa LPDP & Chevening 2027: Strategi Esai Kontribusi",
    summary:
      "Bongkar struktur esai kontribusi yang jujur dan kuat, pemetaan kampus tujuan, serta simulasi tanya-jawab langsung bareng awardee.",
    description: [
      "Membedah 3 pola esai kontribusi yang sering lolos seleksi administrasi",
      "Cara menghubungkan pengalaman kampus/kerja dengan rencana pulang",
      "Live Q&A terbuka + contoh outline esai siap pakai",
    ].join("\n"),
    thumbnailUrl: "/images/auth/auth-right.png",
    format: EventFormat.ONLINE,
    startAt: "2026-12-06T12:30:00.000Z", // 19:30 WIB
    endAt: "2026-12-06T14:15:00.000Z", // 21:15 WIB
    timezone: "Asia/Jakarta",
    meetingUrl: "https://zoom.us/j/98123450001",
    variants: [
      {
        sku: "EVT-LPDP-2027-REG",
        name: "Tiket Regular (Gratis Komunitas)",
        price: 50000,
        freeViaDiscount: true,
        stock: 150,
        soldCount: 132,
        isDefault: true,
        order: 0,
      },
    ],
    speakers: [
      {
        name: "Nadia Rahmawati",
        title: "Awardee LPDP · MSc Public Policy, University of Oxford",
        topic: "Menyusun Esai Kontribusi yang Autentik & Terukur",
        avatarUrl: "/images/universities/oxford.svg",
        order: 0,
      },
    ],
  },
  {
    slug: "english-monday-48-future-dreams",
    categorySlugs: ["english-monday"],
    title:
      "English Monday #48: Talking About Future Dreams Without Overthinking",
    summary:
      "Sesi rutin Senin malam buat latihan ngomong bahasa Inggris di breakout room kecil yang ramah, santai, dan bebas takut salah grammar.",
    description: [
      "Warm-up ice breaking 10 menit biar langsung cair",
      "Diskusi kelompok kecil 5–6 orang per room supaya semua kebagian bicara",
      "Catatan kosakata natural & feedback hangat di akhir sesi",
    ].join("\n"),
    thumbnailUrl: "/images/states/loading.png",
    format: EventFormat.ONLINE,
    startAt: "2026-12-07T13:00:00.000Z", // 20:00 WIB
    endAt: "2026-12-07T14:30:00.000Z", // 21:30 WIB
    timezone: "Asia/Jakarta",
    meetingUrl: "https://zoom.us/j/98123450048",
    variants: [
      {
        sku: "EVT-ENGM-48-REG",
        name: "Breakout Room Pass (Gratis)",
        price: 25000,
        freeViaDiscount: true,
        stock: 60,
        soldCount: 48,
        isDefault: true,
        order: 0,
      },
    ],
    speakers: [
      {
        name: "Raka Pradipta & Tim Fasilitator",
        title: "Fasilitator English Monday · Alumni University of Melbourne",
        topic: "Speaking Naturally About Career & Study Goals",
        avatarUrl: "/images/universities/melbourne.svg",
        order: 0,
      },
    ],
  },
  {
    slug: "tembus-sma-unggulan-sharing-alumni",
    categorySlugs: ["sma-unggulan"],
    title: "Tembus SMA Unggulan: Sharing Alumni & Strategi Belajar Terarah",
    summary:
      "Kupas tuntas jadwal seleksi, tipe soal akademik & psikotes, serta cara atur waktu belajar untuk siswa SMP dan orang tua.",
    description: [
      "Timeline lengkap jalur prestasi, tes tulis, dan wawancara SMA favorit",
      "Strategi manajemen waktu belajar 3 bulan sebelum ujian",
      "Bonus kumpulan latihan soal & sesi tanya-jawab orang tua",
    ].join("\n"),
    thumbnailUrl: "/images/auth/auth-left.png",
    format: EventFormat.ONLINE,
    startAt: "2026-12-12T09:00:00.000Z", // 16:00 WIB
    endAt: "2026-12-12T10:45:00.000Z", // 17:45 WIB
    timezone: "Asia/Jakarta",
    meetingUrl: "https://zoom.us/j/98123450012",
    variants: [
      {
        sku: "EVT-SMAU-2027-REG",
        name: "Webinar Regular + Modul PDF",
        price: 25000,
        stock: 100,
        soldCount: 76,
        isDefault: true,
        order: 0,
      },
      {
        sku: "EVT-SMAU-2027-VIP",
        name: "VIP + Sesi Q&A Orang Tua & Rekaman",
        price: 55000,
        stock: 30,
        soldCount: 14,
        isDefault: false,
        order: 1,
      },
    ],
    speakers: [
      {
        name: "Fathurrahman Al-Farizi",
        title: "Alumni MAN IC & Mahasiswa S1 NUS Singapore",
        topic: "Roadmap Persiapan Akademik & Mental Masuk SMA Unggulan",
        avatarUrl: "/images/universities/nus.svg",
        order: 0,
      },
    ],
  },
  {
    slug: "live-essay-cv-clinic-personal-statement",
    categorySlugs: ["bedah-esai", "beasiswa"],
    title:
      "Live Essay & CV Clinic: Bikin Personal Statement Makin Menonjol",
    summary:
      "Kelas interaktif kuota kecil: kita bedah langsung draf personal statement dan CV akademik peserta baris demi baris.",
    description: [
      "Bedah langsung 4 contoh draf peserta secara anonim & konstruktif",
      "Checklist kesalahan umum CV akademik yang bikin reviewer skip",
      "Akses template personal statement & action verbs sheet",
    ].join("\n"),
    thumbnailUrl: "/images/states/success.png",
    format: EventFormat.ONLINE,
    startAt: "2026-12-14T12:30:00.000Z", // 19:30 WIB
    endAt: "2026-12-14T14:30:00.000Z", // 21:30 WIB
    timezone: "Asia/Jakarta",
    meetingUrl: "https://zoom.us/j/98123450014",
    variants: [
      {
        sku: "EVT-ESAI-2026-REG",
        name: "Workshop Seat (Kuota Terbatas)",
        price: 49000,
        stock: 40,
        soldCount: 31,
        isDefault: true,
        order: 0,
      },
    ],
    speakers: [
      {
        name: "Alya Kusuma",
        title: "Mentor Beasiswa · Ed.M Harvard University",
        topic: "Line-by-Line Review Personal Statement & Academic CV",
        avatarUrl: "/images/universities/harvard.svg",
        order: 0,
      },
    ],
  },
  {
    slug: "ngobrol-karier-kampus-magang-pertama",
    categorySlugs: ["karier", "tech-internship"],
    title: "Ngobrol Karier & Kampus: Dari Magang Pertama ke Global Tech",
    summary:
      "Obrolan santai sambil ngopi soal bangun portofolio dari bangku kuliah, cara tembus magang pertama, hingga transisi ke karier internasional.",
    description: [
      "Cara membangun portofolio nyata meski belum punya pengalaman kerja",
      "Strategi cold-email dan networking yang sopan tapi efektif",
      "Sesi networking santai + clinic portofolio untuk peserta offline di Jakarta",
    ].join("\n"),
    thumbnailUrl: "/images/states/empty-search.png",
    format: EventFormat.HYBRID,
    startAt: "2026-12-19T07:00:00.000Z", // 14:00 WIB
    endAt: "2026-12-19T09:30:00.000Z", // 16:30 WIB
    timezone: "Asia/Jakarta",
    meetingUrl: "https://zoom.us/j/98123450019",
    variants: [
      {
        sku: "EVT-KARIR-2026-ONL",
        name: "Tiket Online (Zoom Live)",
        price: 35000,
        stock: 50,
        soldCount: 31,
        isDefault: true,
        order: 0,
      },
      {
        sku: "EVT-KARIR-2026-OFF",
        name: "Tiket Offline Jakarta (Include Kopi & Snack)",
        price: 75000,
        stock: 30,
        soldCount: 18,
        isDefault: false,
        order: 1,
      },
    ],
    speakers: [
      {
        name: "Dimas Wijaya",
        title: "Product Engineer · MSc ETH Zurich",
        topic: "Portfolio Building & Landing International Tech Internships",
        avatarUrl: "/images/universities/eth-zurich.svg",
        order: 0,
      },
    ],
    venues: [
      {
        venueName: "Kopi Ruang Tengah — Hall Utama",
        label: "Venue Utama (Talkshow)",
        street: "Jl. Kemang Raya No. 48, Bangka, Mampang Prapatan",
        notes: "Samping galeri buku, parkir basement tersedia",
        postalCode: "12730",
        mapsUrl: "https://maps.google.com/?q=-6.2607,106.8135",
        latitude: -6.2607,
        longitude: 106.8135,
        isPrimary: true,
        order: 0,
      },
      {
        venueName: "Ruang Diskusi Lt. 2 — Studio Teman Ngobrol",
        label: "Breakout Room (CV & Portfolio Clinic)",
        street: "Jl. Kemang Raya No. 48 Lt. 2, Bangka, Mampang Prapatan",
        notes: "Naik tangga kayu di sebelah bar kopi",
        postalCode: "12730",
        mapsUrl: "https://maps.google.com/?q=-6.2608,106.8136",
        latitude: -6.2608,
        longitude: 106.8136,
        isPrimary: false,
        order: 1,
      },
    ],
  },
  {
    slug: "english-monday-47-storytelling-interview",
    categorySlugs: ["english-monday"],
    title: "English Monday #47: Storytelling for Scholarship Interviews",
    summary:
      "Latihan menjawab pertanyaan 'Tell me about yourself' dan metode STAR supaya jawaban wawancara beasiswa terdengar natural.",
    description: [
      "Latihan 60-second pitch pakai kerangka STAR",
      "Simulasi berpasangan di breakout room",
      "Rangkuman frasa & catatan sesi tersedia di grup WhatsApp",
    ].join("\n"),
    thumbnailUrl: "/images/states/empty.png",
    format: EventFormat.ONLINE,
    startAt: "2026-11-23T13:00:00.000Z", // 20:00 WIB (past)
    endAt: "2026-11-23T14:30:00.000Z", // 21:30 WIB
    timezone: "Asia/Jakarta",
    meetingUrl: "https://zoom.us/j/98123450047",
    variants: [
      {
        sku: "EVT-ENGM-47-REG",
        name: "Breakout Room Pass (Gratis)",
        price: 25000,
        freeViaDiscount: true,
        stock: 60,
        soldCount: 60,
        isDefault: true,
        order: 0,
      },
    ],
    speakers: [
      {
        name: "Siti Aisyah",
        title: "Awardee Chevening · University of Cambridge",
        topic: "STAR Method & Authentic Storytelling",
        avatarUrl: "/images/universities/cambridge.svg",
        order: 0,
      },
    ],
  },
];

async function ensureFreeEventDiscount(): Promise<number> {
  const existing = await prisma.discount.findFirst({
    where: {
      target: DiscountTarget.TICKET,
      type: DiscountType.PERCENT,
      value: 100,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.discount.create({
    data: {
      target: DiscountTarget.TICKET,
      type: DiscountType.PERCENT,
      value: 100,
      isActive: true,
      translations: {
        create: [
          { locale: "id", name: "Gratis Komunitas Teman Ngobrol" },
          { locale: "en", name: "Free Community Pass" },
        ],
      },
    },
    select: { id: true },
  });
  return created.id;
}

async function resolveDefaultSubdistrictId(): Promise<number | null> {
  // Cari kelurahan Bangka (Jakarta Selatan) dulu; fallback ke kelurahan pertama jika belum/beda.
  const bangka = await prisma.subdistrict.findFirst({
    where: { name: { equals: "Bangka", mode: "insensitive" } },
    select: { id: true },
  });
  if (bangka) return bangka.id;

  const first = await prisma.subdistrict.findFirst({
    select: { id: true },
    orderBy: { id: "asc" },
  });
  return first?.id ?? null;
}

async function ensureCategories(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  // Pass 1: parent categories
  for (const cat of EVENT_CATEGORIES.filter((c) => !c.parentSlug)) {
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      create: {
        slug: cat.slug,
        name: cat.name,
        productType: ProductType.TICKET,
        parentId: null,
        order: cat.order,
        isActive: true,
      },
      update: {
        name: cat.name,
        productType: ProductType.TICKET,
        order: cat.order,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });
    map.set(cat.slug, row.id);
  }
  // Pass 2: child categories
  for (const cat of EVENT_CATEGORIES.filter((c) => c.parentSlug)) {
    const parentId = map.get(cat.parentSlug!) ?? null;
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      create: {
        slug: cat.slug,
        name: cat.name,
        productType: ProductType.TICKET,
        parentId,
        order: cat.order,
        isActive: true,
      },
      update: {
        name: cat.name,
        productType: ProductType.TICKET,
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
  const freeDiscountId = await ensureFreeEventDiscount();
  const categoryMap = await ensureCategories();
  const subdistrictId = await resolveDefaultSubdistrictId();
  if (!subdistrictId) {
    console.warn(
      "⚠️  Tabel subdistricts masih kosong (jalankan `npm run seed:wilayah` dulu agar venue offline ikut ter-seed).",
    );
  }

  for (const ev of EVENTS) {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.upsert({
        where: { slug: ev.slug },
        create: {
          slug: ev.slug,
          type: ProductType.TICKET,
          status: ProductStatus.PUBLISHED,
          isFeatured: Boolean(ev.isFeatured),
          title: ev.title,
          summary: ev.summary,
          description: ev.description,
          thumbnailUrl: ev.thumbnailUrl ?? null,
          publishedAt: new Date("2026-11-20T00:00:00.000Z"),
        },
        update: {
          status: ProductStatus.PUBLISHED,
          isFeatured: Boolean(ev.isFeatured),
          title: ev.title,
          summary: ev.summary,
          description: ev.description,
          thumbnailUrl: ev.thumbnailUrl ?? null,
          deletedAt: null,
        },
        select: { id: true },
      });

      // Sync many-to-many ProductCategory
      await tx.productCategory.deleteMany({
        where: { productId: product.id },
      });
      const catIds = ev.categorySlugs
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

      await tx.eventDetail.upsert({
        where: { productId: product.id },
        create: {
          productId: product.id,
          format: ev.format,
          startAt: new Date(ev.startAt),
          endAt: new Date(ev.endAt),
          timezone: ev.timezone,
          meetingUrl: ev.meetingUrl ?? null,
        },
        update: {
          format: ev.format,
          startAt: new Date(ev.startAt),
          endAt: new Date(ev.endAt),
          timezone: ev.timezone,
          meetingUrl: ev.meetingUrl ?? null,
        },
      });

      // Upsert variants by SKU
      for (const v of ev.variants) {
        await tx.productVariant.upsert({
          where: { sku: v.sku },
          create: {
            productId: product.id,
            sku: v.sku,
            name: v.name,
            price: v.price,
            discountId: v.freeViaDiscount ? freeDiscountId : null,
            stock: v.stock,
            soldCount: v.soldCount,
            isDefault: v.isDefault,
            isActive: true,
            order: v.order,
          },
          update: {
            name: v.name,
            price: v.price,
            discountId: v.freeViaDiscount ? freeDiscountId : null,
            stock: v.stock,
            isDefault: v.isDefault,
            isActive: true,
            order: v.order,
            deletedAt: null,
          },
        });
      }

      // Sync speakers
      await tx.eventSpeaker.deleteMany({
        where: { eventProductId: product.id },
      });
      if (ev.speakers.length > 0) {
        await tx.eventSpeaker.createMany({
          data: ev.speakers.map((s) => ({
            eventProductId: product.id,
            name: s.name,
            title: s.title,
            topic: s.topic ?? null,
            avatarUrl: s.avatarUrl ?? null,
            order: s.order,
          })),
        });
      }

      // Sync physical venues (EventAddress + Address) jika wilayah sudah di-seed
      if (ev.venues && ev.venues.length > 0 && subdistrictId) {
        const existingVenues = await tx.eventAddress.findMany({
          where: { eventProductId: product.id },
          select: { id: true, addressId: true },
        });
        if (existingVenues.length === 0) {
          for (const venue of ev.venues) {
            const addr = await tx.address.create({
              data: {
                street: venue.street,
                notes: venue.notes ?? null,
                postalCode: venue.postalCode ?? null,
                subdistrictId,
                latitude: venue.latitude ?? null,
                longitude: venue.longitude ?? null,
              },
              select: { id: true },
            });
            await tx.eventAddress.create({
              data: {
                eventProductId: product.id,
                addressId: addr.id,
                venueName: venue.venueName,
                label: venue.label,
                mapsUrl: venue.mapsUrl ?? null,
                isPrimary: venue.isPrimary,
                order: venue.order,
              },
            });
          }
        }
      }
    });
  }

  console.log(`✅ Seed selesai: ${EVENTS.length} event siap di database.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
