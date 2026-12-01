import { injectable } from "tsyringe";
import { ArticleType, Continent, Prisma } from "../../generated/prisma/client";
import { t } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import {
  articleCardSelect,
  articleReadSelect,
  publishedArticleWhere,
} from "../article/article.service";
import { PrismaService } from "../prisma/prisma.service";
import { UploadService } from "../upload/upload.service";
import { CreateCampusDTO, UpdateCampusDTO } from "./dto/campus.dto";
import {
  GetAdminCampusesDTO,
  GetCampusShowcaseDTO,
} from "./dto/get-campuses.dto";

/** Urutan baris showcase; benua tanpa kampus aktif tidak dikirim. */
export const CAMPUS_CONTINENT_ORDER: readonly Continent[] = [
  Continent.NORTH_AMERICA,
  Continent.EUROPE,
  Continent.ASIA,
  Continent.OCEANIA,
  Continent.AFRICA,
  Continent.SOUTH_AMERICA,
];

/** Kolom satu kampus untuk admin. */
const campusSelect = {
  id: true,
  publicId: true,
  slug: true,
  name: true,
  shortName: true,
  logoUrl: true,
  logoWide: true,
  countryCode: true,
  continent: true,
  city: true,
  websiteUrl: true,
  description: true,
  order: true,
  isActive: true,
  articleId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CampusSelect;

/** Kolom halaman publik /campus/:slug. */
const campusPublicSelect = {
  publicId: true,
  slug: true,
  name: true,
  shortName: true,
  logoUrl: true,
  logoWide: true,
  countryCode: true,
  continent: true,
  city: true,
  websiteUrl: true,
  description: true,
  articleId: true,
} satisfies Prisma.CampusSelect;

const RELATED_ARTICLES_TAKE = 6;

/** Kolom untuk menilai apakah artikel profil sudah terbit (lihat publishedArticleWhere). */
const publishedFlagSelect = {
  status: true,
  publishScheduledAt: true,
  deletedAt: true,
} satisfies Prisma.ArticleSelect;
type PublishedFlags = Prisma.ArticleGetPayload<{
  select: typeof publishedFlagSelect;
}>;
const isPublished = (a: PublishedFlags, now = new Date()) =>
  a.deletedAt === null &&
  (a.status === "PUBLISHED" ||
    (a.status === "SCHEDULED" &&
      !!a.publishScheduledAt &&
      a.publishScheduledAt <= now));
const stripFlags = <T extends PublishedFlags>({
  status: _s,
  publishScheduledAt: _p,
  deletedAt: _d,
  ...rest
}: T) => rest;

/** Kolom satu logo di showcase. */
const campusShowcaseSelect = {
  slug: true,
  name: true,
  shortName: true,
  logoUrl: true,
  logoWide: true,
  countryCode: true,
} satisfies Prisma.CampusSelect;

type CampusOrder = Prisma.CampusOrderByWithRelationInput;
const CAMPUS_SORT_COLUMNS: Record<string, (d: "asc" | "desc") => CampusOrder> =
  {
    order: (d) => ({ order: d }),
    name: (d) => ({ name: d }),
    countryCode: (d) => ({ countryCode: d }),
    createdAt: (d) => ({ createdAt: d }),
  };

/** Master data kampus: showcase logo per benua dan halaman kampus. */
@injectable()
export class CampusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
    private readonly uploadService: UploadService,
  ) {}

  /** Kampus aktif dikelompokkan per benua, urut `order` lalu nama. */
  getCampusShowcase = async (dto: GetCampusShowcaseDTO) => {
    const { perContinent } = dto;

    const rows = await Promise.all(
      CAMPUS_CONTINENT_ORDER.map((continent) =>
        this.prisma.campus.findMany({
          where: { continent, isActive: true, deletedAt: null },
          orderBy: [{ order: "asc" }, { name: "asc" }, { id: "asc" }],
          take: perContinent,
          select: campusShowcaseSelect,
        }),
      ),
    );

    return {
      data: CAMPUS_CONTINENT_ORDER.map((continent, i) => ({
        continent,
        campuses: rows[i],
      })).filter((group) => group.campuses.length > 0),
    };
  };

  /**
   * Profil kampus + isi artikel type CAMPUS (hanya bila sudah terbit) + artikel
   * terbit lain yang membahas kampus ini (maks. RELATED_ARTICLES_TAKE).
   */
  getCampusBySlug = async (slug: string) => {
    const published = publishedArticleWhere();
    const campus = await this.prisma.campus.findFirst({
      where: { slug, isActive: true, deletedAt: null },
      select: {
        ...campusPublicSelect,
        article: { select: { ...articleReadSelect, ...publishedFlagSelect } },
        relatedArticles: {
          where: { article: { ...published, type: ArticleType.ARTICLE } },
          orderBy: { article: { publishedAt: "desc" } },
          take: RELATED_ARTICLES_TAKE,
          select: { article: { select: articleCardSelect } },
        },
      },
    });
    if (!campus) throw new ApiError("campus.notFound", 404);

    const {
      article,
      relatedArticles,
      articleId: _articleId,
      ...profile
    } = campus;
    return {
      ...profile,
      article: article && isPublished(article) ? stripFlags(article) : null,
      relatedArticles: relatedArticles.map((r) => r.article),
    };
  };

  getAdminCampuses = async (dto: GetAdminCampusesDTO) => {
    const { page, take, sortBy, sortOrder, continent, status } = dto;
    const search = dto.search?.trim();

    const where: Prisma.CampusWhereInput = {
      deletedAt: null,
      ...(continent && { continent }),
      ...(status === "active" && { isActive: true }),
      ...(status === "inactive" && { isActive: false }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { shortName: { contains: search, mode: "insensitive" } },
          { slug: { contains: search, mode: "insensitive" } },
          { city: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      CAMPUS_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "order",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [campuses, count] = await Promise.all([
      this.prisma.campus.findMany({
        where,
        orderBy,
        ...paginationArgs,
        select: campusSelect,
      }),
      this.prisma.campus.count({ where }),
    ]);

    return {
      data: campuses,
      meta: this.paginationService.generateMeta({ page, take, count }),
    };
  };

  getAdminCampus = async (id: number) => {
    const campus = await this.prisma.campus.findFirst({
      where: { id, deletedAt: null },
      select: campusSelect,
    });
    if (!campus) throw new ApiError("campus.notFound", 404);
    return campus;
  };

  createCampus = async (body: CreateCampusDTO) => {
    const slug = body.slug.trim();
    await this.assertSlugFree(slug);
    const articleId = body.articleId ?? null;
    if (articleId) await this.assertArticleFree(articleId);

    return this.prisma.campus.create({
      data: {
        slug,
        name: body.name.trim(),
        shortName: body.shortName?.trim() || null,
        logoUrl: body.logoUrl.trim(),
        logoWide: body.logoWide ?? false,
        countryCode: body.countryCode,
        continent: body.continent,
        city: body.city?.trim() || null,
        websiteUrl: body.websiteUrl?.trim() || null,
        description: body.description?.trim() || null,
        order: body.order ?? 0,
        isActive: body.isActive ?? true,
        articleId,
      },
      select: campusSelect,
    });
  };

  updateCampus = async (id: number, body: UpdateCampusDTO) => {
    const current = await this.prisma.campus.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, slug: true, logoUrl: true, articleId: true },
    });
    if (!current) throw new ApiError("campus.notFound", 404);

    if (body.slug !== undefined && body.slug.trim() !== current.slug)
      await this.assertSlugFree(body.slug.trim());
    if (
      body.articleId !== undefined &&
      body.articleId !== null &&
      body.articleId !== current.articleId
    )
      await this.assertArticleFree(body.articleId);

    const updated = await this.prisma.campus.update({
      where: { id },
      data: {
        ...(body.name !== undefined && { name: body.name.trim() }),
        ...(body.slug !== undefined && { slug: body.slug.trim() }),
        ...(body.shortName !== undefined && {
          shortName: body.shortName?.trim() || null,
        }),
        ...(body.logoUrl !== undefined && { logoUrl: body.logoUrl.trim() }),
        ...(body.logoWide !== undefined && { logoWide: body.logoWide }),
        ...(body.countryCode !== undefined && {
          countryCode: body.countryCode,
        }),
        ...(body.continent !== undefined && { continent: body.continent }),
        ...(body.city !== undefined && { city: body.city?.trim() || null }),
        ...(body.websiteUrl !== undefined && {
          websiteUrl: body.websiteUrl?.trim() || null,
        }),
        ...(body.description !== undefined && {
          description: body.description?.trim() || null,
        }),
        ...(body.order !== undefined && { order: body.order }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.articleId !== undefined && { articleId: body.articleId }),
      },
      select: campusSelect,
    });

    // Logo diganti: hapus berkas lama di storage supaya kuota tidak menumpuk.
    if (updated.logoUrl !== current.logoUrl)
      await this.uploadService.deleteTrackedByUrl(current.logoUrl);
    return updated;
  };

  /** Hapus lunak; tautan artikel dilepas supaya artikelnya bisa dipakai kampus lain. */
  deleteCampus = async (id: number) => {
    const current = await this.prisma.campus.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!current) throw new ApiError("campus.notFound", 404);

    await this.prisma.campus.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, articleId: null },
    });
    return { message: t("campus.deleted") };
  };

  private assertSlugFree = async (slug: string) => {
    // Slug unik termasuk yang terhapus (kolom unik di DB).
    const taken = await this.prisma.campus.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (taken) throw new ApiError("campus.slugTaken", 409);
  };

  /**
   * Artikel profil harus ada, type CAMPUS, belum dihapus, dan belum
   * dipakai kampus lain (kolom unik di DB).
   */
  private assertArticleFree = async (articleId: number) => {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, deletedAt: null },
      select: { type: true },
    });
    if (!article) throw new ApiError("campus.articleNotFound", 400);
    if (article.type !== ArticleType.CAMPUS)
      throw new ApiError("campus.articleTypeMismatch", 400);

    const taken = await this.prisma.campus.findUnique({
      where: { articleId },
      select: { id: true },
    });
    if (taken) throw new ApiError("campus.articleTaken", 409);
  };
}
