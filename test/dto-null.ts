import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

// Helper test untuk `@OptionalNotNull()` / `@OptionalNullable()`
// (`src/utils/optional-field.ts`).
//
// Hanya error pada kolom yang diuji yang diperiksa: kolom wajib lain di DTO
// create memang ikut gagal karena tidak dikirim.

export type DtoNullCase = {
  dto: new () => object;
  /** Kolom NOT NULL: `null` harus 400. */
  rejectsNull: string[];
  /** Kolom yang boleh dikosongkan: `null` diterima. */
  acceptsNull: string[];
};

const failingProperties = async (dto: new () => object, input: object) =>
  (
    await validate(plainToInstance(dto, input), {
      whitelist: true,
      forbidNonWhitelisted: true,
    })
  ).map((e) => e.property);

export const describeDtoNull = (cases: Record<string, DtoNullCase>) =>
  describe.each(Object.entries(cases))(
    "%s",
    (_name, { dto, rejectsNull, acceptsNull }) => {
      if (rejectsNull.length > 0) {
        it.each(rejectsNull)("menolak %s null", async (field) => {
          expect(await failingProperties(dto, { [field]: null })).toContain(
            field,
          );
        });
      }
      if (acceptsNull.length > 0) {
        it.each(acceptsNull)("menerima %s null", async (field) => {
          expect(await failingProperties(dto, { [field]: null })).not.toContain(
            field,
          );
        });
      }
    },
  );
