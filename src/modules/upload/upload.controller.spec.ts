import "reflect-metadata";

jest.mock("../../modules/upload/upload.factory", () => ({
  createStorageProvider: jest.fn().mockReturnValue({
    upload: jest.fn(),
    delete: jest.fn(),
  }),
}));

import { Role } from "../../generated/prisma/client";
import { NextFunction, Request, Response } from "express";
import { UploadController } from "./upload.controller";
import { UploadService } from "./upload.service";

describe("UploadController", () => {
  let uploadController: UploadController;
  let uploadServiceMock: jest.Mocked<UploadService>;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    uploadServiceMock = {
      upload: jest.fn(),
      delete: jest.fn(),
      presign: jest.fn(),
    } as unknown as jest.Mocked<UploadService>;

    uploadController = new UploadController(uploadServiceMock);

    mockRequest = {
      body: {},
      query: {},
      file: undefined,
      user: { id: 1, role: Role.USER, familyId: "fam-1" } as any,
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ─── upload ───────────────────────────────────────────────────────────────

  describe("upload", () => {
    it("should return 201 with upload result on success", async () => {
      const file = {
        originalname: "test.jpg",
        buffer: Buffer.from("data"),
        mimetype: "image/jpeg",
        size: 100,
      } as Express.Multer.File;

      const uploadResult = {
        url: "https://example.com/test.jpg",
        key: "test",
        provider: "cloudinary" as const,
      };
      uploadServiceMock.upload.mockResolvedValueOnce(uploadResult);

      mockRequest.file = file;
      mockRequest.query = { folder: "avatars" };

      await uploadController.upload(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(uploadServiceMock.upload).toHaveBeenCalledWith(
        file,
        { folder: "avatars" },
        1,
      );
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.send).toHaveBeenCalledWith(uploadResult);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Upload failed");
      uploadServiceMock.upload.mockRejectedValueOnce(error);
      mockRequest.file = { originalname: "test.jpg" } as Express.Multer.File;

      await uploadController.upload(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── presign ──────────────────────────────────────────────────────────────

  describe("presign", () => {
    it("should return 200 with presign result on success", async () => {
      const presignResult = {
        url: "https://r2.dev/presigned?sig=abc",
        key: "avatars/uuid.jpg",
        expiresAt: new Date(),
      };
      uploadServiceMock.presign.mockResolvedValueOnce(presignResult);
      mockRequest.body = {
        filename: "photo.jpg",
        contentType: "image/jpeg",
        folder: "avatars",
      };

      await uploadController.presign(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(uploadServiceMock.presign).toHaveBeenCalledWith({
        filename: "photo.jpg",
        contentType: "image/jpeg",
        folder: "avatars",
      });
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(presignResult);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Provider not supported");
      uploadServiceMock.presign.mockRejectedValueOnce(error);
      mockRequest.body = { filename: "photo.jpg", contentType: "image/jpeg" };

      await uploadController.presign(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── delete ───────────────────────────────────────────────────────────────

  describe("delete", () => {
    it("should return 400 when key is missing", async () => {
      mockRequest.body = {};

      await uploadController.delete(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.any(String) }),
      );
    });

    it("should return 200 with success message on successful delete", async () => {
      uploadServiceMock.delete.mockResolvedValueOnce(undefined);
      mockRequest.body = { key: "some/key" };

      await uploadController.delete(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(uploadServiceMock.delete).toHaveBeenCalledWith(
        "some/key",
        1,
        Role.USER,
      );
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.any(String) }),
      );
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Delete failed");
      uploadServiceMock.delete.mockRejectedValueOnce(error);
      mockRequest.body = { key: "some/key" };

      await uploadController.delete(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });
});
