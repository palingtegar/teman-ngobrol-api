import "reflect-metadata";
import { IsOptional, IsString } from "class-validator";
import { NextFunction, Request, Response } from "express";
import { validateQuery } from "./validate-query.middleware";

class SampleQueryDTO {
  @IsOptional()
  @IsString()
  readonly search?: string;
}

describe("validateQuery", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  // Sama regresi dengan validateBody — query string asing (mis. hasil
  // client yang salah ketik atau upaya menyelipkan filter internal) harus
  // ditolak, bukan diam-diam nempel ke req.validatedQuery.
  it("should reject a query param not declared on the DTO", async () => {
    mockRequest = { query: { search: "masjid", hacked: "true" } };

    await validateQuery(SampleQueryDTO)(
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockResponse.status).toHaveBeenCalledWith(400);
    expect(mockResponse.send).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("Field hacked tidak dikenal"),
      }),
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should accept a query with only declared params", async () => {
    mockRequest = { query: { search: "masjid" } };

    await validateQuery(SampleQueryDTO)(
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockNext).toHaveBeenCalled();
    expect(mockRequest.validatedQuery).toEqual({ search: "masjid" });
  });
});
