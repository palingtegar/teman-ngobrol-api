-- CreateEnum
CREATE TYPE "ArticleType" AS ENUM ('ARTICLE', 'CAMPUS_PROFILE');

-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('DRAFT', 'NEED_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SchemaOrgAuthorType" AS ENUM ('PERSON', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "TagFacet" AS ENUM ('GENERAL', 'COUNTRY', 'PROGRAM');

-- CreateEnum
CREATE TYPE "ArticleLinkKind" AS ENUM ('RELATED', 'SEE_ALSO');

-- CreateTable
CREATE TABLE "article_categories" (
    "id" SERIAL NOT NULL,
    "public_id" TEXT NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500),
    "color" VARCHAR(7),
    "icon" VARCHAR(50),
    "parent_id" INTEGER,
    "order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "article_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" SERIAL NOT NULL,
    "public_id" TEXT NOT NULL,
    "type" "ArticleType" NOT NULL,
    "status" "ArticleStatus" NOT NULL DEFAULT 'DRAFT',
    "locale" VARCHAR(10) NOT NULL DEFAULT 'id',
    "translation_group_id" VARCHAR(36),
    "category_id" INTEGER,
    "slug" VARCHAR(255) NOT NULL,
    "title" VARCHAR(500) NOT NULL,
    "subtitle" VARCHAR(500),
    "excerpt" TEXT,
    "body_json" JSONB,
    "body" TEXT,
    "read_time_min" INTEGER,
    "author_id" INTEGER,
    "schema_org_author_type" "SchemaOrgAuthorType",
    "is_ai_generated" BOOLEAN NOT NULL DEFAULT false,
    "ai_model" VARCHAR(100),
    "reviewed_by_id" INTEGER,
    "last_reviewed_at" TIMESTAMP(3),
    "published_at" TIMESTAMP(3),
    "publish_scheduled_at" TIMESTAMP(3),
    "preview_token" VARCHAR(64),
    "preview_token_expires_at" TIMESTAMP(3),
    "primary_image_url" VARCHAR(500),
    "primary_image_alt" VARCHAR(255),
    "meta_title" VARCHAR(60),
    "meta_description" VARCHAR(160),
    "canonical_url" VARCHAR(500),
    "main_topic" VARCHAR(255),
    "same_as" JSONB,
    "about" JSONB,
    "references" JSONB,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "featured_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "facet" "TagFacet" NOT NULL DEFAULT 'GENERAL',
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_tags" (
    "article_id" INTEGER NOT NULL,
    "tag_id" INTEGER NOT NULL,

    CONSTRAINT "article_tags_pkey" PRIMARY KEY ("article_id","tag_id")
);

-- CreateTable
CREATE TABLE "article_campuses" (
    "article_id" INTEGER NOT NULL,
    "campus_id" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "article_campuses_pkey" PRIMARY KEY ("article_id","campus_id")
);

-- CreateTable
CREATE TABLE "article_links" (
    "from_id" INTEGER NOT NULL,
    "to_id" INTEGER NOT NULL,
    "kind" "ArticleLinkKind" NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "article_links_pkey" PRIMARY KEY ("from_id","to_id","kind")
);

-- CreateTable
CREATE TABLE "article_series" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "article_series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_series_items" (
    "series_id" INTEGER NOT NULL,
    "article_id" INTEGER NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "article_series_items_pkey" PRIMARY KEY ("series_id","article_id")
);

-- CreateTable
CREATE TABLE "article_images" (
    "id" SERIAL NOT NULL,
    "article_id" INTEGER NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "alt_text" VARCHAR(255),
    "caption" VARCHAR(500),
    "credit" VARCHAR(255),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "article_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "article_categories_public_id_key" ON "article_categories"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "article_categories_slug_key" ON "article_categories"("slug");

-- CreateIndex
CREATE INDEX "article_categories_parent_id_order_idx" ON "article_categories"("parent_id", "order");

-- CreateIndex
CREATE INDEX "article_categories_is_active_deleted_at_idx" ON "article_categories"("is_active", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "articles_public_id_key" ON "articles"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "articles_slug_key" ON "articles"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "articles_preview_token_key" ON "articles"("preview_token");

-- CreateIndex
CREATE INDEX "articles_type_status_deleted_at_published_at_idx" ON "articles"("type", "status", "deleted_at", "published_at");

-- CreateIndex
CREATE INDEX "articles_status_publish_scheduled_at_idx" ON "articles"("status", "publish_scheduled_at");

-- CreateIndex
CREATE INDEX "articles_category_id_idx" ON "articles"("category_id");

-- CreateIndex
CREATE INDEX "articles_author_id_idx" ON "articles"("author_id");

-- CreateIndex
CREATE INDEX "articles_locale_idx" ON "articles"("locale");

-- CreateIndex
CREATE INDEX "articles_translation_group_id_idx" ON "articles"("translation_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "tags_slug_key" ON "tags"("slug");

-- CreateIndex
CREATE INDEX "tags_facet_label_idx" ON "tags"("facet", "label");

-- CreateIndex
CREATE INDEX "article_tags_tag_id_idx" ON "article_tags"("tag_id");

-- CreateIndex
CREATE INDEX "article_campuses_campus_id_idx" ON "article_campuses"("campus_id");

-- CreateIndex
CREATE INDEX "article_links_to_id_kind_idx" ON "article_links"("to_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "article_series_slug_key" ON "article_series"("slug");

-- CreateIndex
CREATE INDEX "article_series_items_article_id_idx" ON "article_series_items"("article_id");

-- CreateIndex
CREATE UNIQUE INDEX "article_series_items_series_id_order_key" ON "article_series_items"("series_id", "order");

-- CreateIndex
CREATE INDEX "article_images_article_id_display_order_idx" ON "article_images"("article_id", "display_order");

-- AddForeignKey
ALTER TABLE "article_categories" ADD CONSTRAINT "article_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "article_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "article_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_tags" ADD CONSTRAINT "article_tags_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_tags" ADD CONSTRAINT "article_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_campuses" ADD CONSTRAINT "article_campuses_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_campuses" ADD CONSTRAINT "article_campuses_campus_id_fkey" FOREIGN KEY ("campus_id") REFERENCES "campuses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_links" ADD CONSTRAINT "article_links_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_links" ADD CONSTRAINT "article_links_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_series_items" ADD CONSTRAINT "article_series_items_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "article_series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_series_items" ADD CONSTRAINT "article_series_items_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_images" ADD CONSTRAINT "article_images_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
