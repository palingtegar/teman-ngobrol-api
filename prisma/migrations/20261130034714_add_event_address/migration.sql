/*
  Warnings:

  - You are about to drop the column `location_address` on the `event_details` table. All the data in the column will be lost.
  - You are about to drop the column `location_name` on the `event_details` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "event_details" DROP COLUMN "location_address",
DROP COLUMN "location_name";

-- CreateTable
CREATE TABLE "event_addresses" (
    "id" SERIAL NOT NULL,
    "event_product_id" INTEGER NOT NULL,
    "address_id" INTEGER NOT NULL,
    "venue_name" VARCHAR(200) NOT NULL,
    "label" VARCHAR(80),
    "maps_url" VARCHAR(500),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_addresses_address_id_key" ON "event_addresses"("address_id");

-- CreateIndex
CREATE INDEX "event_addresses_event_product_id_order_idx" ON "event_addresses"("event_product_id", "order");

-- AddForeignKey
ALTER TABLE "event_addresses" ADD CONSTRAINT "event_addresses_event_product_id_fkey" FOREIGN KEY ("event_product_id") REFERENCES "event_details"("product_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_addresses" ADD CONSTRAINT "event_addresses_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
