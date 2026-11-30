import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";
import path from "path";
import { env } from "../../../config";
import {
  IStorageProvider,
  PresignOptions,
  PresignResult,
  UploadOptions,
  UploadResult,
} from "../interfaces/storage-provider.interface";

const PRESIGN_EXPIRES_IN = 15 * 60; // 15 menit

export class R2Provider implements IStorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicUrl: string;

  constructor() {
    const {
      R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME,
      R2_PUBLIC_URL,
    } = env();
    this.bucket = R2_BUCKET_NAME!;
    this.publicUrl = R2_PUBLIC_URL!.replace(/\/$/, "");

    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID!,
        secretAccessKey: R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  upload = async (
    file: Express.Multer.File,
    options?: UploadOptions,
  ): Promise<UploadResult> => {
    const ext = path.extname(file.originalname).toLowerCase();
    const folder = options?.folder ? `${options.folder}/` : "";
    const key = `${folder}${randomUUID()}${ext}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ContentLength: file.size,
      }),
    );

    return { url: `${this.publicUrl}/${key}`, key, provider: "r2" };
  };

  delete = async (key: string): Promise<void> => {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  };

  // Generate presigned PUT URL — client upload langsung ke R2 tanpa lewat server.
  // Key di-generate server-side supaya client tidak bisa manipulasi path.
  presign = async ({
    filename,
    contentType,
    folder,
  }: PresignOptions): Promise<PresignResult> => {
    const ext = path.extname(filename).toLowerCase();
    const prefix = folder ? `${folder}/` : "";
    const key = `${prefix}${randomUUID()}${ext}`;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });

    const url = await getSignedUrl(this.client, command, {
      expiresIn: PRESIGN_EXPIRES_IN,
    });

    return {
      url,
      key,
      expiresAt: new Date(Date.now() + PRESIGN_EXPIRES_IN * 1000),
    };
  };
}
