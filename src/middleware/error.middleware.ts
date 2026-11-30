import { Prisma } from "../generated/prisma/client";
import { NextFunction, Request, Response } from "express";
import { MessageKey, t } from "../i18n";
import { ApiError } from "../utils/api-error";
import logger from "../utils/logger";

// Semua respons error berbentuk { code, message } (+ field untuk konflik unik).
// `code` adalah kunci katalog i18n, `message` sudah diterjemahkan sesuai
// Accept-Language request.
const send = (
  res: Response,
  status: number,
  key: MessageKey,
  extra: Record<string, unknown> = {},
) => {
  res.status(status).send({ code: key, message: t(key), ...extra });
};

export function errorMiddleware(
  err: ApiError | Error,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  logger.error({ err, method: req.method, url: req.originalUrl }, err.message);

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        send(res, 409, "errors.conflict", { field: err.meta?.target });
        break;
      case "P2003":
        send(res, 400, "errors.relatedNotFound");
        break;
      case "P2025":
        send(res, 404, "errors.notFound");
        break;
      case "P2020":
        // Angka di luar rentang kolom (mis. id 99999999999 untuk kolom int4).
        send(res, 400, "errors.valueOutOfRange");
        break;
      case "P2024":
        send(res, 503, "errors.unavailable");
        break;
      default:
        send(res, 500, "errors.internal");
        break;
    }
    return;
  }

  // Error dari express.json() (body-parser): body bukan JSON, atau melebihi
  // batas ukuran. Ini kesalahan client, bukan 500.
  const bodyErrorType = (err as { type?: unknown }).type;
  if (bodyErrorType === "entity.parse.failed") {
    send(res, 400, "errors.invalidJson");
    return;
  }
  if (bodyErrorType === "entity.too.large") {
    send(res, 413, "errors.payloadTooLarge");
    return;
  }

  if (
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientRustPanicError
  ) {
    send(res, 503, "errors.unavailable");
    return;
  }

  // Hanya ApiError yang pesannya memang ditulis untuk dibaca user.
  // Error lain (bug, infrastruktur) tidak boleh bocor ke client.
  if (err instanceof ApiError) {
    res.status(err.status).send({ code: err.code, message: err.message });
    return;
  }

  send(res, 500, "errors.internal");
}
