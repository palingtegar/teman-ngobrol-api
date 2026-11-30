import "reflect-metadata";
import { Type } from "class-transformer";
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import { NextFunction, Request, Response } from "express";
import { validateBody } from "./validation.middleware";

class SampleDTO {
  @IsOptional()
  @IsString()
  readonly caption?: string;
}

class NestedChildDTO {
  @IsNotEmpty()
  @IsString()
  readonly key!: string;
}

class SampleWithNestedDTO {
  @IsNotEmpty()
  @IsString()
  readonly title!: string;

  @ValidateNested()
  @Type(() => NestedChildDTO)
  readonly poster!: NestedChildDTO;
}

describe("validateBody", () => {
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

  // Regresi: tanpa whitelist+forbidNonWhitelisted, plainToInstance tetap
  // menyalin field APAPUN yang dikirim client meski tidak ada decorator-nya
  // — service yang naif spread `data: dto` ke Prisma (mis.
  // MosquePhotoService.updatePhoto) jadi rentan mass-assignment (client bisa
  // selipkan field internal seperti "key" yang bukan bagian DTO ini).
  it("should reject a field not declared on the DTO", async () => {
    mockRequest = { body: { caption: "Interior", key: "hacked-key" } };

    await validateBody(SampleDTO)(
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockResponse.status).toHaveBeenCalledWith(400);
    expect(mockResponse.send).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("Field key tidak dikenal"),
      }),
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should accept a body with only declared fields", async () => {
    mockRequest = { body: { caption: "Interior" } };

    await validateBody(SampleDTO)(
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockNext).toHaveBeenCalled();
    expect(mockRequest.body).toEqual({ caption: "Interior" });
  });

  // Regresi: whitelist+forbidNonWhitelisted tidak boleh merusak
  // @ValidateNested() + @Type() (dipakai CreateEventDTO.poster,
  // CreateMosqueDTO.address/signboardPhoto, dst.) — field nested yang valid
  // harus tetap lolos, bukan ikut ditolak sebagai "unknown".
  it("should still accept a valid nested object (ValidateNested + Type)", async () => {
    mockRequest = {
      body: { title: "Kajian", poster: { key: "poster-1" } },
    };

    await validateBody(SampleWithNestedDTO)(
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockNext).toHaveBeenCalled();
    expect(mockRequest.body).toMatchObject({
      title: "Kajian",
      poster: { key: "poster-1" },
    });
  });

  it("should reject an unknown field inside a nested object", async () => {
    mockRequest = {
      body: {
        title: "Kajian",
        poster: { key: "poster-1", hacked: "true" },
      },
    };

    await validateBody(SampleWithNestedDTO)(
      mockRequest as Request,
      mockResponse as Response,
      mockNext,
    );

    expect(mockResponse.status).toHaveBeenCalledWith(400);
    expect(mockNext).not.toHaveBeenCalled();
  });
});
