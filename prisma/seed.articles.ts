/**
 * Seed contoh artikel: artikel umum (type ARTICLE, ditautkan ke kampus terkait)
 * dan artikel profil kampus (type CAMPUS, satu per kampus seed).
 *
 *   npm run seed:campuses   # wajib lebih dulu
 *   npm run seed:articles
 *
 * Idempoten: artikel di-upsert berdasarkan `slug`; isi dirender lewat
 * `renderArticleBody` yang sama dengan API. Penulis = SUPERADMIN pertama.
 * Fakta kampus sengaja dibatasi (tahun berdiri, kota, sistem) tanpa ranking/biaya.
 */
import "dotenv/config";
import {
  ArticleStatus,
  ArticleType,
  Role,
} from "../src/generated/prisma/client";
import { renderArticleBody } from "../src/modules/article/article-body";
import prisma from "../src/prisma";

// ── Pembentuk dokumen Tiptap ────────────────────────────────────────────────
type Node = Record<string, unknown>;
const text = (value: string): Node => ({ type: "text", text: value });
const p = (value: string): Node => ({
  type: "paragraph",
  content: [text(value)],
});
const h2 = (value: string): Node => ({
  type: "heading",
  attrs: { level: 2 },
  content: [text(value)],
});
const ul = (items: string[]): Node => ({
  type: "bulletList",
  content: items.map((item) => ({ type: "listItem", content: [p(item)] })),
});
const quote = (value: string): Node => ({
  type: "blockquote",
  content: [p(value)],
});
const doc = (...content: Node[]) => ({ type: "doc", content });

interface SeedArticle {
  slug: string;
  title: string;
  subtitle?: string;
  excerpt: string;
  body: ReturnType<typeof doc>;
  /** Type ARTICLE: slug kampus terkait. */
  campuses?: string[];
  /** Type CAMPUS: slug kampus pemilik halaman. */
  campus?: string;
  isFeatured?: boolean;
  /** Hari sebelum hari ini (urutan terbit). */
  daysAgo: number;
}

// ── Artikel umum ────────────────────────────────────────────────────────────
const GENERAL: SeedArticle[] = [
  {
    slug: "menyiapkan-dokumen-beasiswa-luar-negeri",
    title: "Menyiapkan Dokumen Beasiswa Luar Negeri Tanpa Panik",
    subtitle: "Daftar periksa yang bisa kamu mulai dari sekarang",
    excerpt:
      "Sebagian besar beasiswa meminta dokumen yang mirip. Siapkan dari jauh hari supaya tenggat tidak terasa mepet.",
    isFeatured: true,
    daysAgo: 2,
    body: doc(
      p(
        "Hampir semua program beasiswa meminta dokumen yang serupa. Kalau disiapkan sejak awal, kamu tinggal menyesuaikan sedikit untuk setiap pendaftaran.",
      ),
      h2("Dokumen yang hampir selalu diminta"),
      ul([
        "Ijazah dan transkrip nilai, beserta terjemahan resmi bila diminta.",
        "Sertifikat kemampuan bahasa (misalnya IELTS atau TOEFL) yang masih berlaku.",
        "Esai atau motivation letter.",
        "Surat rekomendasi dari dosen atau atasan.",
        "CV yang ringkas dan relevan.",
        "Paspor yang masa berlakunya cukup panjang.",
      ]),
      h2("Mulai dari yang paling lama"),
      p(
        "Tes bahasa dan surat rekomendasi biasanya memakan waktu paling lama. Jadwalkan tes lebih awal, dan beri pemberi rekomendasi waktu yang cukup.",
      ),
      quote(
        "Selalu cek persyaratan terbaru di situs resmi penyelenggara beasiswa; aturan bisa berubah tiap tahun.",
      ),
    ),
  },
  {
    slug: "mengenal-sistem-college-oxford-cambridge",
    title: "Mengenal Sistem College di Oxford dan Cambridge",
    excerpt:
      "Di dua kampus tertua Inggris ini, mahasiswa menjadi anggota universitas sekaligus anggota sebuah college. Apa artinya?",
    campuses: ["oxford", "cambridge"],
    daysAgo: 5,
    body: doc(
      p(
        "Oxford dan Cambridge sama-sama memakai sistem collegiate: universitas menyelenggarakan perkuliahan dan ujian, sementara college menjadi rumah bagi mahasiswa.",
      ),
      h2("Apa peran college?"),
      ul([
        "Tempat tinggal, makan, dan kegiatan sosial mahasiswa.",
        "Komunitas kecil lintas jurusan di dalam universitas yang besar.",
        "Untuk jenjang sarjana, pembelajaran kelompok kecil (tutorial di Oxford, supervision di Cambridge).",
      ]),
      h2("Saat mendaftar"),
      p(
        "Pendaftar biasanya bisa memilih college tertentu atau mengajukan open application. Pelajari proses di situs resmi masing-masing kampus sebelum memilih.",
      ),
    ),
  },
  {
    slug: "kuliah-teknik-di-amerika-mit-stanford",
    title: "Kuliah Teknik di Amerika: Melihat MIT dan Stanford",
    excerpt:
      "Dua kampus yang sering disebut saat bicara teknologi. Kenali karakter masing-masing sebelum menyusun rencana studi.",
    campuses: ["mit", "stanford"],
    daysAgo: 9,
    body: doc(
      p(
        "MIT di Cambridge, Massachusetts, dan Stanford di California sama-sama dikenal kuat di bidang sains dan teknik, dengan suasana yang berbeda.",
      ),
      h2("Hal yang perlu kamu pertimbangkan"),
      ul([
        "Lingkungan: kawasan Boston yang padat kampus versus Silicon Valley.",
        "Struktur program dan fleksibilitas memilih mata kuliah.",
        "Riset dosen yang sesuai dengan minatmu, terutama untuk jenjang pascasarjana.",
      ]),
      p(
        "Untuk program pascasarjana, mulailah dengan membaca profil riset dosen dan laboratorium yang menarik minatmu.",
      ),
    ),
  },
  {
    slug: "studi-di-asia-singapura-jepang-korea",
    title: "Studi di Asia: Singapura, Jepang, dan Korea Selatan",
    excerpt:
      "Lebih dekat dari rumah, dengan budaya akademik yang kuat. Kenali NUS, University of Tokyo, dan Seoul National University.",
    campuses: ["nus", "utokyo", "snu"],
    daysAgo: 14,
    body: doc(
      p(
        "Kuliah di Asia sering jadi pilihan karena jaraknya relatif dekat dari Indonesia dan banyak program berbahasa Inggris, terutama di jenjang pascasarjana.",
      ),
      h2("Bahasa pengantar"),
      p(
        "Di Singapura, bahasa Inggris adalah bahasa pengantar utama. Di Jepang dan Korea Selatan, tersedia program berbahasa Inggris, tetapi kemampuan bahasa lokal sangat membantu kehidupan sehari-hari.",
      ),
      h2("Tips awal"),
      ul([
        "Cek apakah program pilihanmu tersedia dalam bahasa Inggris.",
        "Cari beasiswa pemerintah negara tujuan dan beasiswa kampus.",
        "Mulai belajar bahasa lokal dasar sebelum berangkat.",
      ]),
    ),
  },
  {
    slug: "kuliah-di-australia-melbourne-canberra",
    title: "Kuliah di Australia: Melbourne dan Canberra",
    excerpt:
      "Australia termasuk tujuan studi yang populer bagi mahasiswa Indonesia. Kenali University of Melbourne dan ANU.",
    campuses: ["melbourne", "anu"],
    daysAgo: 20,
    body: doc(
      p(
        "Melbourne adalah kota besar yang ramai, sementara Canberra adalah ibu kota yang lebih tenang. Suasana kota ikut menentukan pengalaman kuliahmu.",
      ),
      h2("Yang perlu disiapkan"),
      ul([
        "Persyaratan bahasa Inggris sesuai program.",
        "Visa pelajar dan asuransi kesehatan pelajar internasional.",
        "Rencana tempat tinggal di bulan-bulan pertama.",
      ]),
    ),
  },
  {
    slug: "tahun-pertama-kuliah-di-luar-negeri",
    title: "Bertahan di Tahun Pertama Kuliah di Luar Negeri",
    excerpt:
      "Rindu rumah, sistem belajar baru, dan urusan administrasi. Beberapa kebiasaan kecil yang membantu.",
    daysAgo: 27,
    body: doc(
      p(
        "Tahun pertama sering jadi masa paling berat: adaptasi budaya, cara belajar yang berbeda, dan jauh dari keluarga.",
      ),
      ul([
        "Kenali layanan kampus: konseling, pusat bahasa, dan kantor mahasiswa internasional.",
        "Bangun rutinitas belajar sejak minggu pertama.",
        "Bergabung dengan komunitas mahasiswa Indonesia setempat.",
        "Jangan ragu bertanya ke dosen saat jam konsultasi.",
      ]),
      quote(
        "Pelan-pelan saja. Semua orang butuh waktu untuk menyesuaikan diri.",
      ),
    ),
  },
];

// ── Profil kampus ───────────────────────────────────────────────────────────
const profile = (
  campus: string,
  name: string,
  overview: string[],
  highlights: string[],
  daysAgo: number,
): SeedArticle => ({
  slug: `profil-kampus-${campus}`,
  title: `Mengenal ${name}`,
  excerpt: overview[0],
  campus,
  daysAgo,
  body: doc(
    h2("Sekilas"),
    ...overview.map(p),
    h2("Yang perlu kamu tahu"),
    ul(highlights),
    h2("Sebelum mendaftar"),
    p(
      "Persyaratan, tenggat, dan biaya berbeda untuk setiap program dan bisa berubah. Selalu cek informasi terbaru di situs resmi kampus.",
    ),
  ),
});

const CAMPUS_PROFILES: SeedArticle[] = [
  profile(
    "harvard",
    "Harvard University",
    [
      "Harvard University berdiri pada 1636 di Cambridge, Massachusetts, dan merupakan institusi pendidikan tinggi tertua di Amerika Serikat.",
    ],
    [
      "Terdiri dari banyak fakultas dan sekolah profesional, seperti hukum, bisnis, kedokteran, dan kebijakan publik.",
      "Berada di kawasan Boston yang dipenuhi kampus dan pusat riset.",
    ],
    3,
  ),
  profile(
    "mit",
    "Massachusetts Institute of Technology (MIT)",
    [
      "MIT didirikan pada 1861 dan kini berkampus di Cambridge, Massachusetts, di tepi Sungai Charles.",
    ],
    [
      "Dikenal kuat di bidang sains, teknik, dan teknologi.",
      "Budaya belajar yang menekankan praktik langsung dan riset.",
    ],
    4,
  ),
  profile(
    "stanford",
    "Stanford University",
    [
      "Stanford University didirikan pada 1885 oleh Leland dan Jane Stanford, dan mulai menerima mahasiswa pada 1891.",
    ],
    [
      "Berlokasi di Stanford, California, dekat kawasan Silicon Valley.",
      "Memiliki kampus yang sangat luas dengan beragam fakultas.",
    ],
    5,
  ),
  profile(
    "oxford",
    "University of Oxford",
    [
      "Pengajaran di Oxford sudah berlangsung setidaknya sejak akhir abad ke-11, menjadikannya universitas tertua di dunia berbahasa Inggris.",
    ],
    [
      "Memakai sistem collegiate: mahasiswa menjadi anggota universitas sekaligus anggota sebuah college.",
      "Jenjang sarjana dikenal dengan pembelajaran tutorial dalam kelompok sangat kecil.",
    ],
    6,
  ),
  profile(
    "cambridge",
    "University of Cambridge",
    ["University of Cambridge berdiri pada 1209 di kota Cambridge, Inggris."],
    [
      "Memakai sistem collegiate dengan 31 college.",
      "Pembelajaran kelompok kecil di jenjang sarjana disebut supervision.",
    ],
    7,
  ),
  profile(
    "eth-zurich",
    "ETH Zurich",
    [
      "ETH Zurich didirikan pada 1855 oleh pemerintah federal Swiss dan berlokasi di Zurich.",
    ],
    [
      "Berfokus pada sains, teknologi, teknik, dan matematika.",
      "Banyak program pascasarjana yang diajarkan dalam bahasa Inggris.",
    ],
    8,
  ),
  profile(
    "nus",
    "National University of Singapore (NUS)",
    [
      "Akar NUS bermula dari sekolah kedokteran yang didirikan pada 1905. NUS dalam bentuknya sekarang terbentuk pada 1980.",
    ],
    [
      "Bahasa Inggris adalah bahasa pengantar utama.",
      "Jarak yang dekat dari Indonesia memudahkan pulang-pergi.",
    ],
    10,
  ),
  profile(
    "utokyo",
    "The University of Tokyo",
    [
      "The University of Tokyo (Todai) didirikan pada 1877 dan merupakan salah satu universitas nasional tertua di Jepang.",
    ],
    [
      "Tersedia program berbahasa Inggris, terutama di jenjang pascasarjana.",
      "Kemampuan bahasa Jepang dasar sangat membantu kehidupan sehari-hari.",
    ],
    11,
  ),
  profile(
    "snu",
    "Seoul National University",
    [
      "Seoul National University didirikan pada 1946 sebagai universitas nasional pertama Korea Selatan.",
    ],
    [
      "Kampus utamanya berada di Gwanak, Seoul.",
      "Program internasional tersedia, dan kursus bahasa Korea membantu adaptasi.",
    ],
    12,
  ),
  profile(
    "melbourne",
    "The University of Melbourne",
    [
      "The University of Melbourne didirikan pada 1853 dan merupakan universitas tertua kedua di Australia.",
    ],
    [
      "Kampus utamanya di Parkville, dekat pusat kota Melbourne.",
      "Populer di kalangan mahasiswa internasional, termasuk dari Indonesia.",
    ],
    13,
  ),
  profile(
    "anu",
    "Australian National University (ANU)",
    [
      "ANU didirikan pada 1946 oleh Parlemen Australia dan berlokasi di Canberra, ibu kota Australia.",
    ],
    [
      "Dikenal kuat di bidang riset dan kebijakan publik.",
      "Canberra menawarkan suasana kota yang lebih tenang.",
    ],
    15,
  ),
  profile(
    "cairo",
    "Cairo University",
    [
      "Cairo University didirikan pada 1908 dengan nama Egyptian University dan berlokasi di Giza, Mesir.",
    ],
    [
      "Salah satu universitas modern tertua di dunia Arab.",
      "Bahasa Arab adalah bahasa pengantar di banyak program.",
    ],
    16,
  ),
];

async function upsertArticle(
  type: ArticleType,
  a: SeedArticle,
  authorId: number,
) {
  const rendered = renderArticleBody(a.body);
  const publishedAt = new Date(Date.now() - a.daysAgo * 24 * 60 * 60 * 1000);
  const data = {
    status: ArticleStatus.PUBLISHED,
    locale: "id",
    title: a.title,
    subtitle: a.subtitle ?? null,
    excerpt: a.excerpt,
    bodyJson: a.body,
    body: rendered.html,
    readTimeMin: rendered.readTimeMin,
    authorId,
    publishedAt,
    isFeatured: a.isFeatured ?? false,
    featuredAt: a.isFeatured ? publishedAt : null,
    deletedAt: null,
  };
  return prisma.article.upsert({
    where: { slug: a.slug },
    create: { type, slug: a.slug, ...data },
    update: data,
    select: { id: true },
  });
}

async function main() {
  const author = await prisma.user.findFirst({
    where: { role: Role.SUPERADMIN, deletedAt: null },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (!author)
    throw new Error("Belum ada SUPERADMIN; jalankan seed utama dulu.");

  const campuses = await prisma.campus.findMany({
    where: { deletedAt: null },
    select: { id: true, slug: true },
  });
  const campusId = new Map(campuses.map((c) => [c.slug, c.id]));
  if (!campusId.size)
    throw new Error("Belum ada kampus; jalankan `npm run seed:campuses` dulu.");

  for (const a of GENERAL) {
    const { id } = await upsertArticle(ArticleType.ARTICLE, a, author.id);
    const ids = (a.campuses ?? [])
      .map((slug) => campusId.get(slug))
      .filter((x): x is number => x !== undefined);
    await prisma.$transaction([
      prisma.articleCampus.deleteMany({ where: { articleId: id } }),
      prisma.articleCampus.createMany({
        data: ids.map((cid, order) => ({
          articleId: id,
          campusId: cid,
          order,
        })),
      }),
    ]);
  }

  let linked = 0;
  for (const a of CAMPUS_PROFILES) {
    const cid = a.campus ? campusId.get(a.campus) : undefined;
    if (!cid) {
      console.warn(`Lewati profil ${a.slug}: kampus ${a.campus} tidak ada`);
      continue;
    }
    const { id } = await upsertArticle(ArticleType.CAMPUS, a, author.id);
    await prisma.campus.update({ where: { id: cid }, data: { articleId: id } });
    linked += 1;
  }

  console.log(
    `Seed artikel selesai: ${GENERAL.length} artikel umum, ${linked} profil kampus.`,
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
