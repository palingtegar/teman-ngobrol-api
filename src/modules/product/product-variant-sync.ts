import { Prisma, ProductType } from "../../generated/prisma/client";
import { MessageKey } from "../../i18n";
import { ApiError } from "../../utils/api-error";

/** Satu baris varian dari form admin; `id` diisi untuk varian yang sudah ada. */
export interface ProductVariantInput {
  id?: number;
  name: string;
  sku?: string | null;
  price: number;
  discountId?: number | null;
  stock?: number | null;
  weightGram?: number | null;
  isDefault?: boolean;
  isActive?: boolean;
  order?: number;
}

/**
 * Diskon yang dipasang di varian harus ada, belum dihapus, dan sasarannya sama
 * dengan jenis produk (diskon tiket tidak bisa dipasang di merch).
 */
export const assertVariantDiscounts = async (
  db: Prisma.TransactionClient,
  productType: ProductType,
  variants: { discountId?: number | null }[],
) => {
  const ids = [
    ...new Set(variants.flatMap((v) => (v.discountId ? [v.discountId] : []))),
  ];
  if (ids.length === 0) return;
  const discounts = await db.discount.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { target: true },
  });
  if (discounts.length !== ids.length)
    throw new ApiError("promotion.discountUnavailable", 404);
  if (discounts.some((d) => d.target !== productType))
    throw new ApiError("promotion.targetMismatch", 400);
};

/**
 * Samakan varian produk dengan daftar kiriman admin (dipakai Event & Merch).
 *
 * - Baris ber-`id` di-update, baris tanpa `id` dibuat baru.
 * - Varian lama yang tidak ikut dikirim di-soft delete (riwayat order tetap
 *   menunjuk varian itu) dan SKU-nya dilepas supaya bisa dipakai ulang.
 * - Tepat satu varian default: yang pertama ditandai, atau baris pertama.
 * - Stok tidak boleh di bawah jumlah terjual.
 * - Diskon per varian divalidasi (`assertVariantDiscounts`).
 */
export const syncProductVariants = async (
  tx: Prisma.TransactionClient,
  productId: number,
  variants: ProductVariantInput[],
  variantNotFoundKey: MessageKey,
) => {
  const product = await tx.product.findUniqueOrThrow({
    where: { id: productId },
    select: { type: true },
  });
  await assertVariantDiscounts(tx, product.type, variants);

  const existingVariants = await tx.productVariant.findMany({
    where: { productId, deletedAt: null },
    select: { id: true, soldCount: true },
  });
  const existingById = new Map(existingVariants.map((v) => [v.id, v]));

  for (const variant of variants) {
    if (variant.id === undefined) continue;
    const existing = existingById.get(variant.id);
    if (!existing) throw new ApiError(variantNotFoundKey, 404);
    if (
      variant.stock !== undefined &&
      variant.stock !== null &&
      variant.stock < existing.soldCount
    ) {
      throw new ApiError("product.stockBelowSold", 400, {
        name: variant.name,
        sold: existing.soldCount,
      });
    }
  }

  const keptIds = new Set(
    variants.flatMap((v) => (v.id === undefined ? [] : [v.id])),
  );
  const removedIds = existingVariants
    .filter((v) => !keptIds.has(v.id))
    .map((v) => v.id);

  if (removedIds.length > 0) {
    await tx.productVariant.updateMany({
      where: { id: { in: removedIds } },
      data: {
        deletedAt: new Date(),
        isActive: false,
        isDefault: false,
        sku: null,
      },
    });
  }

  const flaggedDefault = variants.findIndex((v) => v.isDefault);
  const defaultIdx = flaggedDefault === -1 ? 0 : flaggedDefault;

  for (let idx = 0; idx < variants.length; idx++) {
    const variant = variants[idx];
    const data = {
      name: variant.name.trim(),
      sku: variant.sku?.trim() || null,
      price: variant.price,
      discountId: variant.discountId ?? null,
      stock: variant.stock ?? null,
      weightGram: variant.weightGram ?? null,
      isDefault: idx === defaultIdx,
      isActive: variant.isActive ?? true,
      order: variant.order ?? idx,
    };

    if (variant.id === undefined) {
      await tx.productVariant.create({ data: { ...data, productId } });
    } else {
      await tx.productVariant.update({ where: { id: variant.id }, data });
    }
  }
};
