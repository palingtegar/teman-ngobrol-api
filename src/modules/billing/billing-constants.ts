/** Masa bayar checkout. */
export const CHECKOUT_TTL_MS = 60 * 60 * 1000;

/** Masa bayar pesanan buatan admin: tautan dikirim lewat kanal lain, jadi lebih lama dari checkout. */
export const MANAGED_ORDER_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/** Identitas penjual yang disalin ke Invoice (badan usaha platform; NPWP menyusul). */
export const SELLER = {
  name: process.env.INVOICE_SELLER_NAME ?? "Teman Ngobrol",
  address: process.env.INVOICE_SELLER_ADDRESS ?? null,
  taxId: process.env.INVOICE_SELLER_TAX_ID ?? null,
} as const;

/** Tenggang bayar perpanjangan setelah periode berakhir (hari). */
export const RENEWAL_GRACE_DAYS = 7;
