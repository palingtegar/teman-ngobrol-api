import { Request } from "express";
import { JwtPayload } from "../middleware/jwt.middleware";
import { ApiError } from "./api-error";

// Ganti `req.user!` yang cuma type assertion (tidak ada cek runtime) dengan
// pengecekan nyata — kalau middleware auth ternyata tidak terpasang di route,
// ini gagal aman dengan 401 alih-alih crash TypeError saat akses `.id`.
export function requireAuthUser(req: Request): JwtPayload {
  if (!req.user) {
    throw new ApiError("errors.unauthorized", 401);
  }
  return req.user;
}
