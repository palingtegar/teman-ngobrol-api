import { NextFunction, Request, Response } from "express";
import { Prisma } from "../generated/prisma/client";
import { ApiError } from "../utils/api-error";
import { errorMiddleware } from "./error.middleware";

jest.mock("../utils/logger", () => ({
  error: jest.fn(),
}));

describe("errorMiddleware", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = { method: "POST", originalUrl: "/auth/login" };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  it("mengirim pesan ApiError beserta status dan kode kuncinya", () => {
    errorMiddleware(
      new ApiError("user.notFound", 404),
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockResponse.status).toHaveBeenCalledWith(404);
    expect(mockResponse.send).toHaveBeenCalledWith({
      code: "user.notFound",
      message: "User tidak ditemukan",
    });
  });

  it("angka di luar rentang kolom (Prisma P2020) = 400, bukan 500", () => {
    errorMiddleware(
      new Prisma.PrismaClientKnownRequestError("out of range", {
        code: "P2020",
        clientVersion: "x",
      }),
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );
    expect(mockResponse.status).toHaveBeenCalledWith(400);
    expect(mockResponse.send).toHaveBeenCalledWith(
      expect.objectContaining({ code: "errors.valueOutOfRange" }),
    );
  });

  it("tidak membocorkan pesan error internal ke client", () => {
    errorMiddleware(
      new Error(
        "pool timeout: failed to retrieve a connection from pool after 10018ms",
      ),
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockResponse.status).toHaveBeenCalledWith(500);
    const body = (mockResponse.send as jest.Mock).mock.calls[0][0];
    expect(body.message).not.toContain("pool timeout");
    expect(body.message).toBe(
      "Terjadi kesalahan pada server. Silakan coba lagi.",
    );
    expect(body.code).toBe("errors.internal");
  });
});
