import { Role } from "../generated/prisma/client";
import { NextFunction, Request, Response } from "express";
import jwt, { TokenExpiredError } from "jsonwebtoken";
import { ApiError } from "../utils/api-error";

export interface JwtPayload {
  id: number;
  role: Role;
  familyId?: string;
}

export class JwtMiddleware {
  verifyToken = (secretKey: string) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      const token =
        req.headers.authorization?.split(" ")[1] ?? req.cookies?.accessToken;

      if (!token) {
        throw new ApiError("auth.token.missing", 401);
      }

      jwt.verify(
        token,
        secretKey,
        { algorithms: ["HS256"] },
        (err, payload) => {
          if (err) {
            if (err instanceof TokenExpiredError) {
              return next(new ApiError("auth.token.expired", 401));
            }
            return next(new ApiError("auth.token.invalid", 401));
          }

          req.user = payload as JwtPayload;
          next();
        },
      );
    };
  };

  verifyTokenOptional = (secretKey: string) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      const token =
        req.headers.authorization?.split(" ")[1] ?? req.cookies?.accessToken;

      if (!token) return next();

      jwt.verify(
        token,
        secretKey,
        { algorithms: ["HS256"] },
        (err, payload) => {
          if (!err) req.user = payload as JwtPayload;
          next();
        },
      );
    };
  };
}
