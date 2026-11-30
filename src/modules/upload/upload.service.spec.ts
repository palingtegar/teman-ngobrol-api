import "reflect-metadata";

jest.mock("../../modules/upload/upload.factory", () => ({
  createStorageProvider: jest.fn(),
}));

import { mockDeep } from "jest-mock-extended";
import { PrismaClient, Role } from "../../generated/prisma/client";
import { createStorageProvider } from "../../modules/upload/upload.factory";
import { UploadService } from "./upload.service";

describe("UploadService", () => {
  let uploadService: UploadService;
  let storageMock: { upload: jest.Mock; delete: jest.Mock; presign: jest.Mock };
  let prismaMock: ReturnType<typeof mockDeep<PrismaClient>>;

  beforeEach(() => {
    storageMock = {
      upload: jest.fn(),
      delete: jest.fn(),
      presign: jest.fn(),
    };
    prismaMock = mockDeep<PrismaClient>();
    (createStorageProvider as jest.Mock).mockReturnValue(storageMock);
    uploadService = new UploadService(prismaMock as any);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("upload", () => {
    it("should delegate to storage.upload and return UploadResult", async () => {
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
      storageMock.upload.mockResolvedValueOnce(uploadResult);
      prismaMock.userFile.create.mockResolvedValue({ id: 42 } as any);

      const result = await uploadService.upload(file, { folder: "avatars" }, 1);

      expect(storageMock.upload).toHaveBeenCalledWith(file, {
        folder: "avatars",
      });
      // Menyertakan id baris UserFile supaya modul lain bisa menautkan berkas.
      expect(result).toEqual({ ...uploadResult, fileId: 42 });
    });

    it("should not create userFile record when no userId", async () => {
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
      storageMock.upload.mockResolvedValueOnce(uploadResult);

      const result = await uploadService.upload(file, { folder: "avatars" });

      expect(storageMock.upload).toHaveBeenCalledWith(file, {
        folder: "avatars",
      });
      expect(result).toBe(uploadResult);
      expect(prismaMock.userFile.create).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("should throw 404 when file not found", async () => {
      prismaMock.userFile.findUnique.mockResolvedValueOnce(null);
      await expect(
        uploadService.delete("missing/key", 1, Role.USER),
      ).rejects.toMatchObject({ status: 404 });
    });

    it("should throw 403 when user does not own the file", async () => {
      prismaMock.userFile.findUnique.mockResolvedValueOnce({
        userId: 99,
        key: "some/key",
      } as any);
      await expect(
        uploadService.delete("some/key", 1, Role.USER),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("should delete file and record when user owns it", async () => {
      prismaMock.userFile.findUnique.mockResolvedValueOnce({
        userId: 1,
        key: "some/key",
      } as any);
      storageMock.delete.mockResolvedValueOnce(undefined);
      prismaMock.userFile.delete.mockResolvedValueOnce({} as any);

      await uploadService.delete("some/key", 1, Role.USER);

      expect(storageMock.delete).toHaveBeenCalledWith("some/key");
      expect(prismaMock.userFile.delete).toHaveBeenCalledWith({
        where: { key: "some/key" },
      });
    });

    it("should allow admin to delete file owned by another user", async () => {
      prismaMock.userFile.findUnique.mockResolvedValueOnce({
        userId: 99,
        key: "some/key",
      } as any);
      storageMock.delete.mockResolvedValueOnce(undefined);
      prismaMock.userFile.delete.mockResolvedValueOnce({} as any);

      await uploadService.delete("some/key", 1, Role.ADMIN);

      expect(storageMock.delete).toHaveBeenCalledWith("some/key");
    });
  });

  describe("presign", () => {
    it("should delegate to storage.presign when supported", async () => {
      const presignResult = {
        url: "https://r2.dev/presigned",
        key: "avatars/uuid.jpg",
        expiresAt: new Date(),
      };
      storageMock.presign.mockResolvedValueOnce(presignResult);

      const result = await uploadService.presign({
        filename: "photo.jpg",
        contentType: "image/jpeg",
        folder: "avatars",
      });

      expect(storageMock.presign).toHaveBeenCalledWith({
        filename: "photo.jpg",
        contentType: "image/jpeg",
        folder: "avatars",
      });
      expect(result).toBe(presignResult);
    });

    it("should throw 501 when provider does not support presign", async () => {
      const storageWithoutPresign = { upload: jest.fn(), delete: jest.fn() };
      (createStorageProvider as jest.Mock).mockReturnValue(
        storageWithoutPresign,
      );
      const service = new UploadService(prismaMock as any);

      await expect(
        service.presign({ filename: "photo.jpg", contentType: "image/jpeg" }),
      ).rejects.toMatchObject({ status: 501 });
    });
  });
});
