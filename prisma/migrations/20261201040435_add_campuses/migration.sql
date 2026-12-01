-- CreateEnum
CREATE TYPE "Continent" AS ENUM ('ASIA', 'EUROPE', 'NORTH_AMERICA', 'SOUTH_AMERICA', 'AFRICA', 'OCEANIA');

-- CreateTable
CREATE TABLE "campuses" (
    "id" SERIAL NOT NULL,
    "public_id" TEXT NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "short_name" VARCHAR(80),
    "logo_url" VARCHAR(500) NOT NULL,
    "logo_wide" BOOLEAN NOT NULL DEFAULT false,
    "country_code" VARCHAR(2) NOT NULL,
    "continent" "Continent" NOT NULL,
    "city" VARCHAR(120),
    "website_url" VARCHAR(500),
    "description" VARCHAR(500),
    "order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "article_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "campuses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "campuses_public_id_key" ON "campuses"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "campuses_slug_key" ON "campuses"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "campuses_article_id_key" ON "campuses"("article_id");

-- CreateIndex
CREATE INDEX "campuses_continent_is_active_deleted_at_order_idx" ON "campuses"("continent", "is_active", "deleted_at", "order");

-- CreateIndex
CREATE INDEX "campuses_country_code_idx" ON "campuses"("country_code");
