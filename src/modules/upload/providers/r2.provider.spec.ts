import "reflect-metadata";

const mockSend = jest.fn().mockResolvedValue({});
const mockS3Client = jest.fn().mockImplementation(() => ({ send: mockSend }));
const mockPutObjectCommand = jest.fn();
const mockDeleteObjectCommand = jest.fn();
const mockGetSignedUrl = jest
  .fn()
  .mockResolvedValue("https://bucket.r2.dev/presigned-url?sig=abc");

jest.mock("@aws-sdk/client-s3", () => ({
  S3Client: mockS3Client,
  PutObjectCommand: mockPutObjectCommand,
  DeleteObjectCommand: mockDeleteObjectCommand,
}));

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mockGetSignedUrl,
}));

jest.mock("../../../config", () => ({
  env: () => ({
    R2_ACCOUNT_ID: "acc",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "bucket",
    R2_PUBLIC_URL: "https://pub.r2.dev",
  }),
}));

import { R2Provider } from "./r2.provider";

describe("R2Provider", () => {
  let provider: R2Provider;

  const mockFile = {
    originalname: "photo.jpg",
    buffer: Buffer.from("image data"),
    mimetype: "image/jpeg",
    size: 1024,
  } as Express.Multer.File;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSend.mockResolvedValue({});
    provider = new R2Provider();
  });

  describe("upload", () => {
    it("should use folder prefix in key, url starts with public URL, provider=r2", async () => {
      const result = await provider.upload(mockFile, { folder: "avatars" });

      expect(result.key).toMatch(/^avatars\/.+\.jpg$/);
      expect(result.url).toMatch(/^https:\/\/pub\.r2\.dev\/avatars\//);
      expect(result.provider).toBe("r2");

      expect(mockPutObjectCommand).toHaveBeenCalledWith(
        expect.objectContaining({ Bucket: "bucket" }),
      );
      expect(mockSend).toHaveBeenCalled();
    });

    it("should generate key without folder prefix when no folder provided", async () => {
      const result = await provider.upload(mockFile);

      expect(result.key).toMatch(/^[^/]+\.jpg$/);
      expect(result.url).toMatch(/^https:\/\/pub\.r2\.dev\//);
      expect(result.provider).toBe("r2");
    });
  });

  describe("delete", () => {
    it("should call DeleteObjectCommand with correct Bucket and Key", async () => {
      await provider.delete("some/key.jpg");

      expect(mockDeleteObjectCommand).toHaveBeenCalledWith({
        Bucket: "bucket",
        Key: "some/key.jpg",
      });
      expect(mockSend).toHaveBeenCalled();
    });
  });

  describe("presign", () => {
    it("should return presigned url, key with folder prefix, and expiresAt", async () => {
      const result = await provider.presign({
        filename: "avatar.jpg",
        contentType: "image/jpeg",
        folder: "avatars",
      });

      expect(result.url).toBe("https://bucket.r2.dev/presigned-url?sig=abc");
      expect(result.key).toMatch(/^avatars\/.+\.jpg$/);
      expect(result.expiresAt).toBeInstanceOf(Date);
      expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());

      expect(mockPutObjectCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          Bucket: "bucket",
          ContentType: "image/jpeg",
        }),
      );
      expect(mockGetSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { expiresIn: 900 },
      );
    });

    it("should generate key without folder when no folder provided", async () => {
      const result = await provider.presign({
        filename: "doc.pdf",
        contentType: "application/pdf",
      });

      expect(result.key).toMatch(/^[^/]+\.pdf$/);
    });
  });
});
