import { injectable } from "tsyringe";
import { Role } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import logger from "../../utils/logger";
import { PrismaService } from "../prisma/prisma.service";
import {
  PresignOptions,
  IStorageProvider,
  UploadOptions,
  UploadResult,
} from "./interfaces/storage-provider.interface";
import { createStorageProvider } from "./upload.factory";

@injectable()
export class UploadService {
  private readonly storage: IStorageProvider;

  constructor(private readonly prisma: PrismaService) {
    this.storage = createStorageProvider();
    logger.info(
      { provider: process.env.STORAGE_PROVIDER ?? "cloudinary" },
      "Storage provider initialized",
    );
  }

  upload = async (
    file: Express.Multer.File,
    options?: UploadOptions,
    userId?: number,
  ): Promise<UploadResult & { fileId?: number }> => {
    const result = await this.storage.upload(file, options);
    if (!userId) return result;
    const row = await this.prisma.userFile.create({
      data: {
        userId,
        key: result.key,
        url: result.url,
        provider: result.provider,
      },
      select: { id: true },
    });
    // `fileId` dipakai modul lain untuk menautkan berkas (mis. gambar produk).
    return { ...result, fileId: row.id };
  };

  delete = async (
    key: string,
    requestingUserId: number,
    requestingUserRole: Role,
  ): Promise<void> => {
    const userFile = await this.prisma.userFile.findUnique({ where: { key } });
    if (!userFile) throw new ApiError("upload.notFound", 404);

    const isAdmin =
      requestingUserRole === Role.ADMIN ||
      requestingUserRole === Role.SUPERADMIN;
    if (!isAdmin && userFile.userId !== requestingUserId) {
      throw new ApiError("upload.notOwner", 403);
    }

    await this.storage.delete(key);
    await this.prisma.userFile.delete({ where: { key } });
  };

  // Hapus file milik user berdasarkan URL (dipakai saat avatar diganti).
  // Best-effort: file yang tidak tercatat di UserFile (mis. avatar dari Google)
  // diabaikan; kegagalan storage tidak menggagalkan flow pemanggil.
  deleteOwnedByUrl = async (url: string, userId: number): Promise<void> => {
    const userFile = await this.prisma.userFile.findFirst({
      where: { url, userId },
    });
    if (!userFile) return;

    try {
      await this.storage.delete(userFile.key);
      await this.prisma.userFile.delete({ where: { key: userFile.key } });
    } catch (err) {
      logger.warn({ err, key: userFile.key }, "Failed to delete old file");
    }
  };

  /**
   * Berkas tercatat milik pengguna ini (dipakai untuk memastikan URL yang dikirim, mis. logo
   * merchant, memang hasil unggahan pelaku dan bukan URL bebas).
   */
  isOwnedUrl = async (url: string, userId: number): Promise<boolean> =>
    !!(await this.prisma.userFile.findFirst({
      where: { url, userId },
      select: { id: true },
    }));

  /** Seperti `deleteOwnedByUrl` tetapi tanpa syarat pengunggah (berkas milik merchant). */
  deleteTrackedByUrl = async (url: string): Promise<void> => {
    const userFile = await this.prisma.userFile.findFirst({ where: { url } });
    if (!userFile) return;
    try {
      await this.storage.delete(userFile.key);
      await this.prisma.userFile.delete({ where: { key: userFile.key } });
    } catch (err) {
      logger.warn({ err, key: userFile.key }, "Failed to delete old file");
    }
  };

  presign = async (options: PresignOptions) => {
    if (!this.storage.presign) {
      throw new ApiError("upload.presignUnsupported", 501);
    }
    return this.storage.presign(options);
  };
}
