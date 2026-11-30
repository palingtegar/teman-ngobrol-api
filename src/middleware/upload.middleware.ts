import { NextFunction, Request, Response } from "express";
import { fromBuffer } from "file-type";
import multer, { MulterError } from "multer";
import { ApiError } from "../utils/api-error";

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "application/pdf",
];

const MAX_FILE_SIZE_MB = Number(process.env.UPLOAD_MAX_MB ?? 10);

const multerInstance = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new ApiError("upload.unsupportedType", 415, {
          type: file.mimetype,
        }) as unknown as null,
        false,
      );
    }
  },
});

export const uploadSingle =
  (fieldName: string) => (req: Request, res: Response, next: NextFunction) => {
    multerInstance.single(fieldName)(req, res, (err) => {
      if (!err) return next();
      if (err instanceof MulterError && err.code === "LIMIT_FILE_SIZE") {
        return next(
          new ApiError("upload.tooLarge", 413, { max: MAX_FILE_SIZE_MB }),
        );
      }
      next(err);
    });
  };

export const requireFile = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  if (!req.file) return next(new ApiError("upload.fileMissing", 400));
  next();
};

// Validasi magic bytes — cek actual file signature, bukan hanya MIME dari header.
// Mencegah file berbahaya yang di-rename extensinya (misal .exe → .jpg).
export const validateFileType = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  if (!req.file) return next();

  // SVG dan PDF tidak punya magic bytes standar yang dikenali file-type,
  // fallback ke MIME yang sudah divalidasi multer fileFilter.
  const SKIP_MAGIC_BYTES = ["image/svg+xml", "application/pdf"];
  if (SKIP_MAGIC_BYTES.includes(req.file.mimetype)) return next();

  try {
    const detected = await fromBuffer(req.file.buffer);
    if (!detected || !ALLOWED_MIME_TYPES.includes(detected.mime)) {
      return next(
        new ApiError("upload.invalidType", 415, {
          type: detected?.mime ?? "unknown",
        }),
      );
    }

    // Pastikan magic bytes sesuai dengan MIME yang diklaim client
    if (detected.mime !== req.file.mimetype) {
      return next(new ApiError("upload.typeMismatch", 415));
    }

    next();
  } catch {
    next(new ApiError("upload.validateFailed", 400));
  }
};
