import { generateHTML } from "@tiptap/html/server";
import Image from "@tiptap/extension-image";
import StarterKit from "@tiptap/starter-kit";
import { ApiError } from "../../utils/api-error";

/**
 * Ekstensi Tiptap yang dikenal API. HARUS sama dengan editor di web
 * (`teman-ngobrol-web/src/features/dashboard/articles/editor/extensions.ts`);
 * node/mark di luar daftar ini ditolak.
 */
export const ARTICLE_EXTENSIONS = [StarterKit, Image];

const SAFE_URL = /^(https?:\/\/|\/(?!\/)|mailto:|#)/i;
const WORDS_PER_MINUTE = 200;
const MAX_NODES = 20_000;

type TiptapNode = {
  type?: unknown;
  text?: unknown;
  attrs?: Record<string, unknown>;
  marks?: { type?: unknown; attrs?: Record<string, unknown> }[];
  content?: unknown;
};

/**
 * Validasi dokumen Tiptap lalu render ke HTML. URL gambar & tautan dibatasi ke
 * http(s), path relatif, mailto, dan anchor. Mengembalikan teks polos untuk
 * estimasi waktu baca.
 */
export function renderArticleBody(doc: Record<string, unknown>) {
  if (doc.type !== "doc") throw new ApiError("article.invalidBody", 400);

  let count = 0;
  const words: string[] = [];
  const walk = (node: TiptapNode) => {
    if (++count > MAX_NODES) throw new ApiError("article.invalidBody", 400);
    if (
      typeof node !== "object" ||
      node === null ||
      typeof node.type !== "string"
    )
      throw new ApiError("article.invalidBody", 400);
    if (node.type === "image") {
      const src = node.attrs?.src;
      if (typeof src !== "string" || !SAFE_URL.test(src))
        throw new ApiError("article.invalidBody", 400);
    }
    for (const mark of node.marks ?? []) {
      const href = mark.attrs?.href;
      if (
        mark.type === "link" &&
        (typeof href !== "string" || !SAFE_URL.test(href))
      )
        throw new ApiError("article.invalidBody", 400);
    }
    if (typeof node.text === "string") words.push(node.text);
    if (node.content !== undefined) {
      if (!Array.isArray(node.content))
        throw new ApiError("article.invalidBody", 400);
      node.content.forEach((child) => walk(child as TiptapNode));
    }
  };
  walk(doc as TiptapNode);

  let html: string;
  try {
    html = generateHTML(doc as never, ARTICLE_EXTENSIONS);
  } catch {
    // Node/mark yang tidak dikenal ekstensi.
    throw new ApiError("article.invalidBody", 400);
  }

  const wordCount = words.join(" ").split(/\s+/).filter(Boolean).length;
  return {
    html,
    readTimeMin: wordCount
      ? Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE))
      : null,
  };
}
