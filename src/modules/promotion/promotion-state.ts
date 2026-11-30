import { Prisma } from "../../generated/prisma/client";

/**
 * Keadaan promosi pada suatu waktu (diskon dan voucher memakai kolom yang sama:
 * isActive, startsAt, endsAt):
 *   INACTIVE  - dimatikan admin
 *   SCHEDULED - aktif tetapi belum mulai
 *   RUNNING   - aktif dan di dalam rentang waktu
 *   ENDED     - aktif tetapi sudah lewat endsAt
 */
export const PROMOTION_STATES = [
  "INACTIVE",
  "SCHEDULED",
  "RUNNING",
  "ENDED",
] as const;
export type PromotionState = (typeof PROMOTION_STATES)[number];

interface Windowed {
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

export function promotionState(p: Windowed, now: Date): PromotionState {
  if (!p.isActive) return "INACTIVE";
  if (p.startsAt && p.startsAt > now) return "SCHEDULED";
  if (p.endsAt && p.endsAt <= now) return "ENDED";
  return "RUNNING";
}

type Where = { isActive?: boolean } & {
  startsAt?: Prisma.DateTimeNullableFilter | null | Date;
  endsAt?: Prisma.DateTimeNullableFilter | null | Date;
  AND?: Where[];
  OR?: Where[];
};

/** Syarat Prisma untuk satu keadaan; sama artinya dengan `promotionState`. */
const stateWhere = (state: PromotionState, now: Date): Where => {
  switch (state) {
    case "INACTIVE":
      return { isActive: false };
    case "SCHEDULED":
      return { isActive: true, startsAt: { gt: now } };
    case "ENDED":
      return { isActive: true, endsAt: { lte: now } };
    case "RUNNING":
      return {
        isActive: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      };
  }
};

/** Gabungan (ATAU) beberapa keadaan. */
export const statesWhere = (states: PromotionState[], now: Date): Where => ({
  OR: states.map((s) => stateWhere(s, now)),
});

/** Promosi yang sedang berlaku (untuk perhitungan harga). */
export const runningWhere = (now: Date): Where => stateWhere("RUNNING", now);
