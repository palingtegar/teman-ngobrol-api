import { plainToInstance } from "class-transformer";
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  validateSync,
} from "class-validator";

class EnvConfig {
  @IsNotEmpty()
  @IsNumber()
  readonly PORT!: number;

  @IsNotEmpty()
  @IsString()
  readonly DATABASE_URL!: string;

  @IsNotEmpty()
  @IsString()
  readonly JWT_SECRET!: string;

  @IsOptional()
  @IsString()
  readonly MAIL_USER?: string;

  @IsOptional()
  @IsString()
  readonly MAIL_PASSWORD?: string;

  @IsOptional()
  @IsString()
  readonly CLOUDINARY_CLOUD_NAME?: string;

  @IsOptional()
  @IsString()
  readonly CLOUDINARY_API_KEY?: string;

  @IsOptional()
  @IsString()
  readonly CLOUDINARY_API_SECRET?: string;

  // Google OAuth — opsional, login Google akan menolak request (503) jika belum di-set
  @IsOptional()
  @IsString()
  readonly GOOGLE_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  readonly GOOGLE_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  readonly GOOGLE_CALLBACK_URL?: string;

  @IsOptional()
  @IsString()
  readonly FRONTEND_URL?: string;

  // File upload — pilih provider: "cloudinary" (default) atau "r2"
  @IsOptional()
  @IsString()
  readonly STORAGE_PROVIDER?: string;

  // Cloudflare R2 (hanya diperlukan jika STORAGE_PROVIDER=r2)
  @IsOptional()
  @IsString()
  readonly R2_ACCOUNT_ID?: string;

  @IsOptional()
  @IsString()
  readonly R2_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  readonly R2_SECRET_ACCESS_KEY?: string;

  @IsOptional()
  @IsString()
  readonly R2_BUCKET_NAME?: string;

  @IsOptional()
  @IsString()
  readonly R2_PUBLIC_URL?: string;
}

export const env = () => {
  const envConfig = plainToInstance(EnvConfig, process.env, {
    enableImplicitConversion: true, // Automatically convert types (e.g., string to number)
  });

  const errors = validateSync(envConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(
      `Environment validation error: ${errors
        .map((err) => Object.values(err.constraints || {}).join(", "))
        .join("; ")}`,
    );
  }

  return envConfig;
};
