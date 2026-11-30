import { DEFAULT_LOCALE, getLocale, isLocale } from "../i18n";
import { ApiError } from "./api-error";

/** Terjemahan sesuai bahasa request, jatuh ke `id`, lalu ke yang pertama ada. */
export function pickTranslation<T extends { locale: string }>(
  list: T[],
  locale: string = getLocale(),
): T | undefined {
  return (
    list.find((x) => x.locale === locale) ??
    list.find((x) => x.locale === DEFAULT_LOCALE) ??
    list[0]
  );
}

/**
 * Memeriksa daftar terjemahan: bahasa harus didukung (`SUPPORTED_LOCALES`), tidak
 * boleh ganda, dan (bila `requireDefault`) memuat bahasa bawaan `id`.
 */
export function assertLocales(
  list: { locale: string }[],
  requireDefault = true,
): void {
  const seen = new Set<string>();
  for (const { locale } of list) {
    if (!isLocale(locale)) {
      throw new ApiError("translation.localeInvalid", 400, { locale });
    }
    if (seen.has(locale)) {
      throw new ApiError("translation.duplicate", 400, { locale });
    }
    seen.add(locale);
  }
  if (requireDefault && !seen.has(DEFAULT_LOCALE)) {
    throw new ApiError("translation.idRequired", 400);
  }
}
