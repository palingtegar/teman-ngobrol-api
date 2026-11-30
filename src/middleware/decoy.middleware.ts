import type { NextFunction, Request, Response } from "express";

/**
 * Halaman umpan: meniru halaman error Chrome "This site can't be reached"
 * (DNS_PROBE_FINISHED_NXDOMAIN) untuk orang yang membuka API langsung lewat
 * browser. Ini hanya menyamarkan, bukan pengamanan: auth & validasi tetap
 * dikerjakan di tempat lain.
 *
 * Hanya dipakai untuk navigasi browser (Accept memuat text/html). Client API
 * (fetch/axios/curl dengan Accept JSON) tetap menerima respons JSON biasa.
 */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const isBrowserNavigation = (req: Request): boolean =>
  req.method === "GET" && (req.headers.accept ?? "").includes("text/html");

const page = (host: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${host}</title>
<style>
  body{margin:0;background:#fff;color:#202124;font-family:Roboto,Arial,sans-serif;font-size:1rem}
  main{max-width:600px;margin:0 auto;padding:0 20px;position:relative;top:23vh}
  svg{width:72px;height:72px;margin-bottom:24px}
  h1{font-size:1.5rem;font-weight:400;margin:0 0 16px}
  p{margin:0 0 16px;color:#5f6368;font-size:.875rem;line-height:1.5}
  .code{font-size:.75rem;color:#5f6368;text-transform:uppercase;margin-top:24px}
  .row{display:flex;justify-content:flex-end;margin-top:48px}
  a.btn{background:#1a73e8;color:#fff;text-decoration:none;font-size:.875rem;
    padding:8px 16px;border-radius:18px}
</style></head><body><main>
<svg viewBox="0 0 72 72" fill="none" stroke="#5f6368" stroke-width="3" aria-hidden="true">
  <path d="M14 6h32l12 12v48H14z"/><path d="M46 6v12h12"/>
  <path d="M30 42h4M42 42h4M30 54c3-4 11-4 14 0"/>
</svg>
<h1>This site can’t be reached</h1>
<p>Check if there is a typo in ${host}.</p>
<p class="code">DNS_PROBE_FINISHED_NXDOMAIN</p>
<div class="row"><a class="btn" href="">Reload</a></div>
</main></body></html>`;

export const sendDecoyPage = (req: Request, res: Response): void => {
  res
    .status(404)
    .type("html")
    .set("Cache-Control", "no-store")
    .send(page(escapeHtml(req.hostname || "localhost")));
};

/** Root `/`: umpan untuk browser, teks biasa untuk selain itu. */
export const rootHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (isBrowserNavigation(req)) return sendDecoyPage(req, res);
  next();
};
