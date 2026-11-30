import { AsyncLocalStorage } from "async_hooks";
import en from "./locales/en.json";
import id from "./locales/id.json";

/**
 * i18n untuk pesan API (error, sukses, email).
 *
 * - Katalog: `locales/id.json` (default) dan `locales/en.json`, struktur wajib sama.
 * - Kunci diketik: `MessageKey` diturunkan dari struktur `id.json`, jadi typo kunci
 *   gagal di compile time.
 * - Locale per request disimpan di AsyncLocalStorage oleh `localeMiddleware`, sehingga
 *   service/util cukup memanggil `t(key)` tanpa menerima parameter locale.
 * - Di luar request (unit test, cron) `t()` memakai `DEFAULT_LOCALE`.
 * - Kunci yang tidak ada di locale aktif jatuh ke `id`, lalu ke kunci itu sendiri.
 */

export const SUPPORTED_LOCALES = ["id", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "id";

type Catalog = typeof id;

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? `${P}${K}`
    : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

export type MessageKey = Leaves<Catalog>;
export type MessageParams = Record<string, string | number>;

const catalogs: Record<Locale, Catalog> = { id, en: en as Catalog };

const localeStorage = new AsyncLocalStorage<Locale>();

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

/** Nilai tersimpan (mis. kolom users.locale) → Locale yang didukung, atau DEFAULT_LOCALE. */
export function toLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Locale request saat ini, atau DEFAULT_LOCALE di luar konteks request. */
export function getLocale(): Locale {
  return localeStorage.getStore() ?? DEFAULT_LOCALE;
}

/** Jalankan `fn` dengan locale tertentu (dipakai middleware dan test). */
export function runWithLocale<T>(locale: Locale, fn: () => T): T {
  return localeStorage.run(locale, fn);
}

/**
 * Pilih locale dari header Accept-Language, mis. "en-US,en;q=0.9,id;q=0.8".
 * Hanya tag bahasa utama yang dicocokkan (en-US → en). Tidak ada yang cocok →
 * DEFAULT_LOCALE.
 */
export function resolveLocale(acceptLanguage?: string | null): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;

  const candidates = acceptLanguage
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q ? Number(q.slice(2)) : 1;
      return {
        lang: tag.trim().toLowerCase().split("-")[0],
        weight: Number.isNaN(weight) ? 0 : weight,
        index,
      };
    })
    .filter((c) => c.lang && c.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);

  for (const c of candidates) {
    if (isLocale(c.lang)) return c.lang;
  }
  return DEFAULT_LOCALE;
}

function lookup(catalog: Catalog, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in (node as object)) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Terjemahkan `key` ke locale aktif (atau `locale` bila diberikan). */
export function t(
  key: MessageKey,
  params?: MessageParams,
  locale: Locale = getLocale(),
): string {
  const text =
    lookup(catalogs[locale], key) ?? lookup(catalogs[DEFAULT_LOCALE], key);
  return interpolate(text ?? key, params);
}

/** Cek apakah string adalah kunci katalog yang valid (dipakai formatter validasi). */
export function hasMessageKey(key: string): key is MessageKey {
  return lookup(catalogs[DEFAULT_LOCALE], key) !== undefined;
}

/** Locale Intl untuk format tanggal di email. */
export function intlLocale(locale: Locale = getLocale()): string {
  return locale === "en" ? "en-US" : "id-ID";
}
