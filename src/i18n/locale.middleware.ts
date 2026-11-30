import { NextFunction, Request, Response } from "express";
import { resolveLocale, runWithLocale } from "./index";

// Dipasang paling awal di app.ts supaya semua middleware/route/error handler
// berjalan di dalam konteks locale (AsyncLocalStorage). Client cukup mengirim
// header Accept-Language: id | en. Header Content-Language dikirim balik agar
// client tahu bahasa pesan yang diterimanya.
export function localeMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const locale = resolveLocale(req.headers["accept-language"]);
  req.locale = locale;
  res.setHeader("Content-Language", locale);
  runWithLocale(locale, () => next());
}
