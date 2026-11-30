import { ClassConstructor, plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { NextFunction, Request, Response } from "express";
import { formatValidationErrors } from "../i18n/validation-errors";

export function validateBody<T extends object>(dtoClass: ClassConstructor<T>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const dtoInstance = plainToInstance(dtoClass, req.body || {});

    // whitelist+forbidNonWhitelisted — tanpa ini, plainToInstance tetap
    // menyalin field APAPUN yang dikirim client ke instance (class-validator
    // cuma validasi field yang punya decorator, tidak menolak field asing),
    // jadi service yang naif spread `data: dto` ke Prisma (mis. updatePhoto)
    // rentan mass-assignment (client bisa selipkan field internal seperti
    // `key`/`mosqueNumber`/`verificationStatus` yang bukan bagian DTO).
    const errors = await validate(dtoInstance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    if (errors.length > 0) {
      res.status(400).send(formatValidationErrors(errors));
      return;
    }

    req.body = dtoInstance;

    next();
  };
}
