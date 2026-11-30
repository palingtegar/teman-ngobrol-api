-- AlterTable
ALTER TABLE "products" ADD COLUMN     "category" VARCHAR(64),
ADD COLUMN     "is_featured" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "products_type_category_status_deleted_at_idx" ON "products"("type", "category", "status", "deleted_at");
