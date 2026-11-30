import { Prisma } from "../../generated/prisma/client";

const str = (v: unknown) =>
  typeof v === "string" && v.trim() ? v.trim() : null;

const nestedName = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? str((v as Record<string, unknown>).name)
    : str(v);

/**
 * Snapshot alamat kirim (JSON di Order MERCH) -> bentuk tampilan. Toleran pada
 * dua bentuk lama/baru (`street`/`addressLine`, wilayah berupa objek atau string).
 */
export const toShippingAddressView = (snapshot: Prisma.JsonValue | null) => {
  const raw =
    snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
      ? (snapshot as Record<string, unknown>)
      : null;
  if (!raw) return null;
  return {
    label: str(raw.label),
    recipientName: str(raw.recipientName),
    phone: str(raw.phone) ?? str(raw.recipientPhone),
    addressLine: str(raw.street) ?? str(raw.addressLine),
    subdistrict: nestedName(raw.subdistrict),
    district: nestedName(raw.district),
    city: nestedName(raw.city),
    province: nestedName(raw.province),
    postalCode: str(raw.postalCode),
  };
};
