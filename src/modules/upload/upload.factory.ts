import { IStorageProvider } from "./interfaces/storage-provider.interface";
import { CloudinaryProvider } from "./providers/cloudinary.provider";
import { R2Provider } from "./providers/r2.provider";

type StorageProviderName = "cloudinary" | "r2";

const VALID_PROVIDERS: StorageProviderName[] = ["cloudinary", "r2"];

export function createStorageProvider(): IStorageProvider {
  const raw = (process.env.STORAGE_PROVIDER ?? "cloudinary").toLowerCase();

  if (!VALID_PROVIDERS.includes(raw as StorageProviderName)) {
    throw new Error(
      `STORAGE_PROVIDER "${raw}" tidak valid. Pilih: ${VALID_PROVIDERS.join(", ")}`,
    );
  }

  const provider = raw as StorageProviderName;

  if (provider === "r2") return new R2Provider();
  return new CloudinaryProvider();
}
