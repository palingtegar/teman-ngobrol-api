import { ValidateIf, ValidationOptions } from "class-validator";

// Pengganti `@IsOptional()` untuk DTO body.
//
// `@IsOptional()` melewati validasi untuk `undefined` DAN `null`. Pada kolom
// NOT NULL, `null` yang lolos berakhir sebagai 500 dari Prisma, diabaikan
// tanpa pesan (`dto.x ?? current`), atau tersimpan sebagai data yang tidak sah
// (`dto.x !== undefined`).
//
// | decorator             | tidak dikirim | `null`   | dipakai untuk            |
// | --------------------- | ------------- | -------- | ------------------------ |
// | `@OptionalNotNull()`  | dilewati      | 400      | kolom NOT NULL           |
// | `@OptionalNullable()` | dilewati      | diterima | kolom yang boleh kosong  |
//
// DTO query tidak perlu keduanya: nilai dari query string tidak pernah `null`.

export const OptionalNotNull = (options?: ValidationOptions) =>
  ValidateIf((_, value) => value !== undefined, options);

export const OptionalNullable = (options?: ValidationOptions) =>
  ValidateIf((_, value) => value !== null && value !== undefined, options);
