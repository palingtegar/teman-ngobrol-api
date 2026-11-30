/** Slug dari nama: huruf kecil ASCII, angka, dan tanda hubung tunggal. Kosong bila tak ada karakter yang bisa dipakai. */
export const slugify = (name: string, maxLength = 60): string =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " dan ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
