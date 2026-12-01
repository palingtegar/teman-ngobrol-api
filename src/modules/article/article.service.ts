import { injectable } from "tsyringe";
import {
  ArticleStatus,
  ArticleType,
  Prisma,
} from "../../generated/prisma/client";
import { t } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { renderArticleBody } from "./article-body";
import { CreateArticleDTO, UpdateArticleDTO } from "./dto/article.dto";
import { GetAdminArticlesDTO, GetArticlesDTO } from "./dto/get-articles.dto";

/**
 * Syarat artikel tampil publik: PUBLISHED, atau SCHEDULED yang waktunya sudah
 * lewat (tanpa cron; status tetap SCHEDULED sampai diubah admin).
 */
export const publishedArticleWhere = (
  now: Date = new Date(),
): Prisma.ArticleWhereInput => ({
  deletedAt: null,
  OR: [
    { status: ArticleStatus.PUBLISHED },
    { status: ArticleStatus.SCHEDULED, publishScheduledAt: { lte: now } },
  ],
});

const campusRefSelect = {
  id: true,
  slug: true,
  name: true,
  shortName: true,
  logoUrl: true,
  logoWide: true,
} satisfies Prisma.CampusSelect;

const authorSelect = {
  id: true,
  displayName: true,
  fullName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

/** Satu baris di daftar admin. */
const articleListSelect = {
  id: true,
  publicId: true,
  type: true,
  status: true,
  locale: true,
  slug: true,
  title: true,
  excerpt: true,
  primaryImageUrl: true,
  isFeatured: true,
  publishedAt: true,
  publishScheduledAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: authorSelect },
  campus: { select: campusRefSelect },
  _count: { select: { campuses: true } },
} satisfies Prisma.ArticleSelect;
type ArticleListRow = Prisma.ArticleGetPayload<{
  select: typeof articleListSelect;
}>;
const toArticleListItem = ({ _count, ...row }: ArticleListRow) => ({
  ...row,
  campusCount: _count.campuses,
});

/** Detail admin (form editor). */
const articleAdminSelect = {
  id: true,
  publicId: true,
  type: true,
  status: true,
  locale: true,
  slug: true,
  title: true,
  subtitle: true,
  excerpt: true,
  bodyJson: true,
  readTimeMin: true,
  primaryImageUrl: true,
  primaryImageAlt: true,
  metaTitle: true,
  metaDescription: true,
  isFeatured: true,
  publishedAt: true,
  publishScheduledAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: authorSelect },
  campus: { select: campusRefSelect },
  campuses: {
    orderBy: { order: "asc" },
    select: { campus: { select: campusRefSelect } },
  },
} satisfies Prisma.ArticleSelect;
type ArticleAdminRow = Prisma.ArticleGetPayload<{
  select: typeof articleAdminSelect;
}>;
const toArticleAdmin = ({ campuses, ...row }: ArticleAdminRow) => ({
  ...row,
  campuses: campuses.map((c) => c.campus),
});

/** Kartu artikel publik (daftar & "artikel terkait"). */
export const articleCardSelect = {
  slug: true,
  title: true,
  excerpt: true,
  primaryImageUrl: true,
  primaryImageAlt: true,
  readTimeMin: true,
  publishedAt: true,
  author: { select: { displayName: true, fullName: true } },
} satisfies Prisma.ArticleSelect;

/** Isi artikel untuk dibaca publik. */
export const articleReadSelect = {
  ...articleCardSelect,
  subtitle: true,
  body: true,
  primaryImageAlt: true,
  metaTitle: true,
  metaDescription: true,
  updatedAt: true,
} satisfies Prisma.ArticleSelect;

type ArticleOrder = Prisma.ArticleOrderByWithRelationInput;
const ARTICLE_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => ArticleOrder
> = {
  updatedAt: (d) => ({ updatedAt: d }),
  publishedAt: (d) => ({ publishedAt: { sort: d, nulls: "last" } }),
  createdAt: (d) => ({ createdAt: d }),
  title: (d) => ({ title: d }),
};

/**
 * Artikel Teman Ngobrol. Type ARTICLE = blog (/articles/:slug), type CAMPUS =
 * isi halaman kampus (/campus/:slug, lewat Campus.articleId).
 */
@injectable()
export class ArticleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  // ── Publik ───────────────────────────────────────────────────────────────

  getArticles = async (dto: GetArticlesDTO) => {
    const { page, take } = dto;
    const search = dto.search?.trim();

    const where: Prisma.ArticleWhereInput = {
      ...publishedArticleWhere(),
      type: ArticleType.ARTICLE,
      ...(dto.campus && {
        campuses: {
          some: { campus: { slug: dto.campus, deletedAt: null } },
        },
      }),
      ...(search && {
        AND: [
          {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { excerpt: { contains: search, mode: "insensitive" } },
            ],
          },
        ],
      }),
    };

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [articles, count] = await Promise.all([
      this.prisma.article.findMany({
        where,
        orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
        ...paginationArgs,
        select: articleCardSelect,
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      data: articles,
      meta: this.paginationService.generateMeta({ page, take, count }),
    };
  };

  getArticleBySlug = async (slug: string) => {
    const article = await this.prisma.article.findFirst({
      where: { ...publishedArticleWhere(), type: ArticleType.ARTICLE, slug },
      select: {
        ...articleReadSelect,
        campuses: {
          where: { campus: { isActive: true, deletedAt: null } },
          orderBy: { order: "asc" },
          select: { campus: { select: campusRefSelect } },
        },
      },
    });
    if (!article) throw new ApiError("article.notFound", 404);
    const { campuses, ...rest } = article;
    return { ...rest, campuses: campuses.map((c) => c.campus) };
  };

  // ── Admin ────────────────────────────────────────────────────────────────

  getAdminArticles = async (dto: GetAdminArticlesDTO) => {
    const { page, take, sortBy, sortOrder, type, status } = dto;
    const search = dto.search?.trim();

    const where: Prisma.ArticleWhereInput = {
      deletedAt: null,
      ...(type && { type }),
      ...(status && { status }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { slug: { contains: search, mode: "insensitive" } },
          { campus: { name: { contains: search, mode: "insensitive" } } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      ARTICLE_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "updatedAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [articles, count] = await Promise.all([
      this.prisma.article.findMany({
        where,
        orderBy,
        ...paginationArgs,
        select: articleListSelect,
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      data: articles.map(toArticleListItem),
      meta: this.paginationService.generateMeta({ page, take, count }),
    };
  };

  getAdminArticle = async (id: number) => {
    const article = await this.prisma.article.findFirst({
      where: { id, deletedAt: null },
      select: articleAdminSelect,
    });
    if (!article) throw new ApiError("article.notFound", 404);
    return toArticleAdmin(article);
  };

  createArticle = async (body: CreateArticleDTO, authorId: number) => {
    const slug = body.slug.trim();
    await this.assertSlugFree(slug);
    this.assertTypeFields(body.type, body);
    const status = body.status ?? ArticleStatus.DRAFT;
    const scheduledAt = this.resolveSchedule(status, body.publishScheduledAt);
    const rendered = body.bodyJson ? renderArticleBody(body.bodyJson) : null;
    if (body.campusId) await this.assertCampusFree(body.campusId, null);
    if (body.campusIds?.length) await this.assertCampusesExist(body.campusIds);

    const id = await this.prisma.$transaction(async (tx) => {
      const article = await tx.article.create({
        data: {
          type: body.type,
          status,
          locale: body.locale ?? "id",
          slug,
          title: body.title.trim(),
          subtitle: body.subtitle?.trim() || null,
          excerpt: body.excerpt?.trim() || null,
          bodyJson: (body.bodyJson ?? undefined) as
            | Prisma.InputJsonValue
            | undefined,
          body: rendered?.html ?? null,
          readTimeMin: rendered?.readTimeMin ?? null,
          authorId,
          publishScheduledAt: scheduledAt,
          publishedAt: this.publishedAtFor(status, scheduledAt, null),
          primaryImageUrl: body.primaryImageUrl?.trim() || null,
          primaryImageAlt: body.primaryImageAlt?.trim() || null,
          metaTitle: body.metaTitle?.trim() || null,
          metaDescription: body.metaDescription?.trim() || null,
          isFeatured: body.isFeatured ?? false,
          featuredAt: body.isFeatured ? new Date() : null,
        },
        select: { id: true },
      });
      if (body.campusId)
        await tx.campus.update({
          where: { id: body.campusId },
          data: { articleId: article.id },
        });
      if (body.campusIds?.length)
        await tx.articleCampus.createMany({
          data: body.campusIds.map((campusId, order) => ({
            articleId: article.id,
            campusId,
            order,
          })),
        });
      return article.id;
    });
    return this.getAdminArticle(id);
  };

  updateArticle = async (id: number, body: UpdateArticleDTO) => {
    const current = await this.prisma.article.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        type: true,
        slug: true,
        status: true,
        publishScheduledAt: true,
        publishedAt: true,
        isFeatured: true,
      },
    });
    if (!current) throw new ApiError("article.notFound", 404);

    if (body.slug !== undefined && body.slug.trim() !== current.slug)
      await this.assertSlugFree(body.slug.trim());
    this.assertTypeFields(current.type, body);
    if (body.campusId) await this.assertCampusFree(body.campusId, id);
    if (body.campusIds?.length) await this.assertCampusesExist(body.campusIds);

    const status = body.status ?? current.status;
    const scheduledAt = this.resolveSchedule(
      status,
      body.publishScheduledAt === undefined
        ? current.publishScheduledAt?.toISOString()
        : body.publishScheduledAt,
    );
    const rendered =
      body.bodyJson === undefined
        ? undefined
        : body.bodyJson && renderArticleBody(body.bodyJson);

    await this.prisma.$transaction(async (tx) => {
      await tx.article.update({
        where: { id },
        data: {
          ...(body.title !== undefined && { title: body.title.trim() }),
          ...(body.slug !== undefined && { slug: body.slug.trim() }),
          ...(body.subtitle !== undefined && {
            subtitle: body.subtitle?.trim() || null,
          }),
          ...(body.excerpt !== undefined && {
            excerpt: body.excerpt?.trim() || null,
          }),
          ...(rendered !== undefined && {
            bodyJson: body.bodyJson
              ? (body.bodyJson as Prisma.InputJsonValue)
              : Prisma.DbNull,
            body: rendered?.html ?? null,
            readTimeMin: rendered?.readTimeMin ?? null,
          }),
          ...(body.locale !== undefined && { locale: body.locale }),
          status,
          publishScheduledAt: scheduledAt,
          publishedAt: this.publishedAtFor(
            status,
            scheduledAt,
            current.publishedAt,
          ),
          ...(body.primaryImageUrl !== undefined && {
            primaryImageUrl: body.primaryImageUrl?.trim() || null,
          }),
          ...(body.primaryImageAlt !== undefined && {
            primaryImageAlt: body.primaryImageAlt?.trim() || null,
          }),
          ...(body.metaTitle !== undefined && {
            metaTitle: body.metaTitle?.trim() || null,
          }),
          ...(body.metaDescription !== undefined && {
            metaDescription: body.metaDescription?.trim() || null,
          }),
          ...(body.isFeatured !== undefined && {
            isFeatured: body.isFeatured,
            featuredAt:
              body.isFeatured && !current.isFeatured ? new Date() : undefined,
          }),
        },
      });

      // Type CAMPUS: pindahkan tautan ke kampus baru (atau lepas bila null).
      if (body.campusId !== undefined) {
        await tx.campus.updateMany({
          where: {
            articleId: id,
            ...(body.campusId && { id: { not: body.campusId } }),
          },
          data: { articleId: null },
        });
        if (body.campusId)
          await tx.campus.update({
            where: { id: body.campusId },
            data: { articleId: id },
          });
      }

      // Type ARTICLE: ganti seluruh daftar kampus terkait.
      if (body.campusIds !== undefined) {
        await tx.articleCampus.deleteMany({ where: { articleId: id } });
        if (body.campusIds.length)
          await tx.articleCampus.createMany({
            data: body.campusIds.map((campusId, order) => ({
              articleId: id,
              campusId,
              order,
            })),
          });
      }
    });
    return this.getAdminArticle(id);
  };

  /** Hapus lunak; tautan ke halaman kampus dilepas. Slug tetap terpakai. */
  deleteArticle = async (id: number) => {
    const current = await this.prisma.article.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!current) throw new ApiError("article.notFound", 404);

    await this.prisma.$transaction([
      this.prisma.campus.updateMany({
        where: { articleId: id },
        data: { articleId: null },
      }),
      this.prisma.article.update({
        where: { id },
        data: { deletedAt: new Date(), isFeatured: false },
      }),
    ]);
    return { message: t("article.deleted") };
  };

  // ── Aturan ───────────────────────────────────────────────────────────────

  private assertSlugFree = async (slug: string) => {
    // Slug unik termasuk yang terhapus (kolom unik di DB).
    const taken = await this.prisma.article.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (taken) throw new ApiError("article.slugTaken", 409);
  };

  /** `campusId` hanya untuk type CAMPUS; `campusIds` hanya untuk ARTICLE. */
  private assertTypeFields = (
    type: ArticleType,
    body: { campusId?: number | null; campusIds?: number[] },
  ) => {
    if (type === ArticleType.CAMPUS && body.campusIds?.length)
      throw new ApiError("article.typeFieldMismatch", 400);
    if (type === ArticleType.ARTICLE && body.campusId)
      throw new ApiError("article.typeFieldMismatch", 400);
  };

  /** Kampus ada dan belum memakai artikel lain. */
  private assertCampusFree = async (
    campusId: number,
    articleId: number | null,
  ) => {
    const campus = await this.prisma.campus.findFirst({
      where: { id: campusId, deletedAt: null },
      select: { articleId: true },
    });
    if (!campus) throw new ApiError("article.campusNotFound", 400);
    if (campus.articleId !== null && campus.articleId !== articleId)
      throw new ApiError("article.campusTaken", 409);
  };

  private assertCampusesExist = async (campusIds: number[]) => {
    const found = await this.prisma.campus.count({
      where: { id: { in: campusIds }, deletedAt: null },
    });
    if (found !== campusIds.length)
      throw new ApiError("article.campusNotFound", 400);
  };

  /** SCHEDULED wajib punya waktu terbit; status lain mengosongkannya. */
  private resolveSchedule = (
    status: ArticleStatus,
    scheduledAt: string | null | undefined,
  ): Date | null => {
    if (status !== ArticleStatus.SCHEDULED) return null;
    if (!scheduledAt) throw new ApiError("article.scheduleRequired", 400);
    return new Date(scheduledAt);
  };

  /**
   * publishedAt: SCHEDULED = waktu jadwal; PUBLISHED = tetap bila sudah pernah
   * terbit, selain itu sekarang; status lain = tetap (riwayat terbit pertama).
   */
  private publishedAtFor = (
    status: ArticleStatus,
    scheduledAt: Date | null,
    current: Date | null,
  ): Date | null => {
    if (status === ArticleStatus.SCHEDULED) return scheduledAt;
    if (status === ArticleStatus.PUBLISHED) return current ?? new Date();
    return current;
  };
}
