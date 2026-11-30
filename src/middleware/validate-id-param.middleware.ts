import { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/api-error";

// Pastikan :id di URL berupa bilangan bulat positif sebelum masuk controller,
// supaya input non-numerik (mis. "/users/abc") ditolak 400 di sini,
// bukan jadi NaN yang diteruskan ke query Prisma dan berujung error 500 generic.
export function validateIdParam(paramName: string = "id") {
  return (req: Request, _res: Response, next: NextFunction) => {
    const raw = req.params[paramName];
    // Batas int4 (kolom id PostgreSQL): angka di atasnya membuat query gagal 500.
    if (!/^\d+$/.test(raw) || Number(raw) > 2_147_483_647) {
      next(new ApiError("errors.invalidIdParam", 400, { param: paramName }));
      return;
    }
    next();
  };
}
