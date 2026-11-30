import { Transform } from "class-transformer";

// Pengubah nilai query string untuk DTO daftar. Semuanya KETAT: nilai yang tidak
// bisa dibaca dibiarkan apa adanya sehingga validator menolaknya dengan 400,
// bukan diam-diam ditafsirkan (mis. parseInt("12abc") = 12, atau "foo" = false).

/** "12" -> 12. "12abc", "1.5", "" tetap string dan ditolak oleh @IsInt. */
export const ToInt = () =>
  Transform(({ value }) =>
    typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value,
  );

/** "true"/"false" -> boolean. Nilai lain tetap dan ditolak oleh @IsBoolean. */
export const ToBoolean = () =>
  Transform(({ value }) =>
    value === "true" ? true : value === "false" ? false : value,
  );

/**
 * "a,b,c" atau a=1&a=2 -> ["a","b","c"]. Dipakai untuk filter berisi banyak nilai
 * (mis. ?status=ACTIVE,DRAFT). Pasangkan dengan @IsEnum(X, { each: true }).
 */
export const ToList = () =>
  Transform(({ value }) => {
    const parts = Array.isArray(value) ? value : [value];
    if (!parts.every((p) => typeof p === "string")) return value;
    return (parts as string[])
      .flatMap((p) => p.split(","))
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
  });

/** Daftar bilangan bulat: "1,2,3" -> [1,2,3]. */
export const ToIntList = () =>
  Transform(({ value }) => {
    const parts = Array.isArray(value) ? value : [value];
    if (!parts.every((p) => typeof p === "string")) return value;
    return (parts as string[])
      .flatMap((p) => p.split(","))
      .map((p) => p.trim())
      .filter((p) => p.length > 0)
      .map((p) => (/^-?\d+$/.test(p) ? Number(p) : p));
  });
