import { v2 as cloudinary } from "cloudinary";
import { Readable } from "stream";
import { env } from "../../../config";
import {
  IStorageProvider,
  UploadOptions,
  UploadResult,
} from "../interfaces/storage-provider.interface";

export class CloudinaryProvider implements IStorageProvider {
  constructor() {
    const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
      env();
    cloudinary.config({
      cloud_name: CLOUDINARY_CLOUD_NAME,
      api_key: CLOUDINARY_API_KEY,
      api_secret: CLOUDINARY_API_SECRET,
    });
  }

  private bufferToStream(buffer: Buffer): Readable {
    const readable = new Readable();
    readable._read = () => {};
    readable.push(buffer);
    readable.push(null);
    return readable;
  }

  upload = (
    file: Express.Multer.File,
    options?: UploadOptions,
  ): Promise<UploadResult> => {
    return new Promise((resolve, reject) => {
      const stream = this.bufferToStream(file.buffer);
      const uploadStream = cloudinary.uploader.upload_stream(
        { folder: options?.folder },
        (error, result) => {
          if (error || !result)
            return reject(error ?? new Error("Cloudinary upload failed"));
          resolve({
            url: result.secure_url,
            key: result.public_id,
            provider: "cloudinary",
          });
        },
      );
      stream.pipe(uploadStream);
    });
  };

  delete = async (key: string): Promise<void> => {
    await cloudinary.uploader.destroy(key);
  };
}
