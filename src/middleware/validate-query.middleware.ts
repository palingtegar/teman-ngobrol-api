import { ClassConstructor, plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { NextFunction, Request, Response } from "express";
import { formatValidationErrors } from "../i18n/validation-errors";

// Padanan validateBody untuk query string — belum ada sebelumnya di codebase ini,
// jadi endpoint GET dengan query wajib (mis. search) tidak pernah benar-benar
// divalidasi di runtime meski DTO-nya sudah punya decorator class-validator.
export function validateQuery<T extends object>(dtoClass: ClassConstructor<T>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const dtoInstance = plainToInstance(dtoClass, req.query || {});

    // whitelist+forbidNonWhitelisted — sama alasan dengan validateBody
    // (validation.middleware.ts): tanpa ini field query asing tetap nempel
    // di instance dan bisa lolos ke service kalau service naif spread
    // seluruh dto.
    const errors = await validate(dtoInstance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    if (errors.length > 0) {
      res.status(400).send(formatValidationErrors(errors));
      return;
    }

    req.validatedQuery = dtoInstance;

    next();
  };
}
