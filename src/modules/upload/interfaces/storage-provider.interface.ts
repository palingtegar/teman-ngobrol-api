export interface UploadResult {
  url: string;
  key: string;
  provider: "cloudinary" | "r2";
}

export interface UploadOptions {
  folder?: string;
}

export interface PresignOptions {
  filename: string;
  contentType: string;
  folder?: string;
}

export interface PresignResult {
  url: string;
  key: string;
  expiresAt: Date;
}

export interface IStorageProvider {
  upload(
    file: Express.Multer.File,
    options?: UploadOptions,
  ): Promise<UploadResult>;
  delete(key: string): Promise<void>;
  presign?(options: PresignOptions): Promise<PresignResult>;
}
