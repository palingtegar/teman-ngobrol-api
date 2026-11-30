import { NextFunction, Request, Response } from "express";

type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

// Bungkus controller async supaya rejection otomatis diteruskan ke next(error),
// tanpa try/catch berulang di tiap method.
export function asyncHandler(handler: AsyncRequestHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    return handler(req, res, next).catch(next);
  };
}
