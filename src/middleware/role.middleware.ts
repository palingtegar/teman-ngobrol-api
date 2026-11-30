import { Role } from "../generated/prisma/client";
import { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/api-error";

export const verifyRole = (roles: string[]) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userRole = req.user?.role;

      if (!userRole || !roles.includes(userRole)) {
        throw new ApiError("errors.forbidden", 403);
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};

// Typed variadic helper — requireRole(Role.ADMIN, Role.SUPERADMIN)
export const requireRole = (...roles: Role[]) => verifyRole(roles);
