import "reflect-metadata";
import { NextFunction, Request, Response } from "express";
import { validateQuery } from "../../../middleware/validate-query.middleware";
import { PaginationQueryParams } from "./pagination.dto";

// `page=0` atau negatif membuat `skip` negatif di service (`(page - 1) *
// take`), dan Prisma melempar galat mentah — 500, bukan 400. Diuji di sini
// karena tiap DTO daftar (merchant, channel, katalog, dst) mewarisi kelas ini.
describe("PaginationQueryParams", () => {
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  it.each(["0", "-1"])("menolak page=%s dengan 400", async (page) => {
    await validateQuery(PaginationQueryParams)(
      { query: { page } } as unknown as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockResponse.status).toHaveBeenCalledWith(400);
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("menerima page kosong (bawaan 1)", async () => {
    await validateQuery(PaginationQueryParams)(
      { query: {} } as unknown as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockNext).toHaveBeenCalled();
  });
});
