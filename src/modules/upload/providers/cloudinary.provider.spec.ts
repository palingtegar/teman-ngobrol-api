import "reflect-metadata";

const mockUploadStream = jest.fn();
const mockDestroy = jest.fn();
const mockConfig = jest.fn();

jest.mock("cloudinary", () => ({
  v2: {
    config: mockConfig,
    uploader: {
      upload_stream: mockUploadStream,
      destroy: mockDestroy,
    },
  },
}));

jest.mock("../../../config", () => ({
  env: () => ({
    CLOUDINARY_CLOUD_NAME: "test",
    CLOUDINARY_API_KEY: "key",
    CLOUDINARY_API_SECRET: "secret",
  }),
}));

import { CloudinaryProvider } from "./cloudinary.provider";

describe("CloudinaryProvider", () => {
  let provider: CloudinaryProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    provider = new CloudinaryProvider();
  });

  describe("upload", () => {
    it("should call upload_stream and return url, key, provider=cloudinary", async () => {
      const cloudinaryResult = {
        secure_url: "https://res.cloudinary.com/test.jpg",
        public_id: "test",
      };

      // Simulate upload_stream calling its callback synchronously
      mockUploadStream.mockImplementationOnce(
        (_options: any, callback: Function) => {
          callback(null, cloudinaryResult);
          // Return a writable stream stub
          return {
            on: jest.fn(),
            write: jest.fn(),
            end: jest.fn(),
          };
        },
      );

      const file = {
        originalname: "test.jpg",
        buffer: Buffer.from("image data"),
        mimetype: "image/jpeg",
        size: 100,
      } as Express.Multer.File;

      const result = await provider.upload(file, { folder: "avatars" });

      expect(mockUploadStream).toHaveBeenCalledWith(
        { folder: "avatars" },
        expect.any(Function),
      );
      expect(result).toEqual({
        url: "https://res.cloudinary.com/test.jpg",
        key: "test",
        provider: "cloudinary",
      });
    });

    it("should reject when upload_stream returns an error", async () => {
      const uploadError = new Error("Cloudinary error");

      mockUploadStream.mockImplementationOnce(
        (_options: any, callback: Function) => {
          callback(uploadError, null);
          return {
            on: jest.fn(),
            write: jest.fn(),
            end: jest.fn(),
          };
        },
      );

      const file = {
        originalname: "test.jpg",
        buffer: Buffer.from("image data"),
        mimetype: "image/jpeg",
        size: 100,
      } as Express.Multer.File;

      await expect(provider.upload(file)).rejects.toThrow("Cloudinary error");
    });
  });

  describe("delete", () => {
    it("should call cloudinary.uploader.destroy with the key", async () => {
      mockDestroy.mockResolvedValueOnce({ result: "ok" });

      await provider.delete("some/public_id");

      expect(mockDestroy).toHaveBeenCalledWith("some/public_id");
    });
  });
});
