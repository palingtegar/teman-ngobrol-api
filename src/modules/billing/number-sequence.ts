import { Prisma } from "../../generated/prisma/client";

type Tx = Prisma.TransactionClient;

export type NumberPrefix = "ORD" | "INV" | "PAY";

/**
 * Nomor dokumen berikutnya, mis. ORD-2026-000123. Dinaikkan atomik dengan
 * INSERT ... ON CONFLICT DO UPDATE RETURNING di transaksi pembuat: dua transaksi
 * bersamaan tidak pernah mendapat nomor sama. Nomor boleh bolong bila transaksi gagal.
 */
export const nextNumber = async (
  tx: Tx,
  prefix: NumberPrefix,
  now = new Date(),
): Promise<string> => {
  const year = now.getFullYear();
  const rows = await tx.$queryRaw<{ last_value: number }[]>`
    INSERT INTO number_sequences (prefix, year, last_value)
    VALUES (${prefix}, ${year}, 1)
    ON CONFLICT (prefix, year)
    DO UPDATE SET last_value = number_sequences.last_value + 1
    RETURNING last_value`;
  return `${prefix}-${year}-${String(rows[0].last_value).padStart(6, "0")}`;
};
