import { ApiError } from "../../utils/api-error";

const MAX_INT4 = 2_147_483_647;

interface Window {
  startsAt: Date | null;
  endsAt: Date | null;
}

export function assertWindow({ startsAt, endsAt }: Window): void {
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new ApiError("promotion.windowInvalid", 400);
  }
}

/** Nilai diskon: persen 1..100, nominal 1..int4. */
export function assertDiscountValue(
  type: "PERCENT" | "FIXED",
  value: number,
): void {
  if (type === "PERCENT") {
    if (value < 1 || value > 100)
      throw new ApiError("promotion.percentRange", 400);
  } else if (value < 1 || value > MAX_INT4) {
    throw new ApiError("promotion.valueRange", 400);
  }
}

/** Nilai voucher mengikuti jenisnya. */
export const assertVoucherValue = assertDiscountValue;

export interface DiscountRule {
  type: "PERCENT" | "FIXED";
  value: number;
  maxAmount: number | null;
}

/**
 * Potongan untuk satu harga (Rupiah bulat). PERCENT dibulatkan ke bawah lalu dibatasi
 * `maxAmount`; FIXED memotong nominal tetap. Tidak pernah melebihi harganya sendiri.
 */
export function discountAmount(price: number, rule: DiscountRule): number {
  const raw =
    rule.type === "PERCENT"
      ? Math.floor((price * rule.value) / 100)
      : rule.value;
  const capped =
    rule.type === "PERCENT" && rule.maxAmount != null
      ? Math.min(raw, rule.maxAmount)
      : raw;
  return Math.max(0, Math.min(capped, price));
}
