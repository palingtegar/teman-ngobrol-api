import { discountAmount, DiscountRule } from "../promotion/promotion-rules";
import { promotionState } from "../promotion/promotion-state";

/** Diskon yang terpasang di varian (cukup kolom yang dipakai hitungan harga). */
export interface VariantDiscount extends DiscountRule {
  id: number;
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  deletedAt: Date | null;
}

/** Diskon hanya dihitung bila belum dihapus dan sedang berjalan (RUNNING). */
export const runningDiscountOf = <D extends VariantDiscount>(
  discount: D | null,
  now: Date,
): D | null =>
  discount &&
  !discount.deletedAt &&
  promotionState(discount, now) === "RUNNING"
    ? discount
    : null;

/** Harga satu unit varian: harga normal, potongan diskon berjalan, dan harga akhir. */
export const priceVariant = (
  variant: { price: number; discount: VariantDiscount | null },
  now: Date,
) => {
  const discount = runningDiscountOf(variant.discount, now);
  const off = discount ? discountAmount(variant.price, discount) : 0;
  return {
    price: variant.price,
    discountId: discount?.id ?? null,
    discountAmount: off,
    effectivePrice: Math.max(0, variant.price - off),
  };
};
