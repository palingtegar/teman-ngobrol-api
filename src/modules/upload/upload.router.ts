import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import {
  requireFile,
  uploadSingle,
  validateFileType,
} from "../../middleware/upload.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { PresignDTO } from "./dto/presign.dto";
import { UploadController } from "./upload.controller";

@autoInjectable()
export class UploadRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly uploadController: UploadController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);

    // POST /upload?folder=avatars  — multipart/form-data, field name: "file"
    this.router.post(
      "/",
      auth,
      uploadSingle("file"),
      requireFile,
      validateFileType,
      this.uploadController.upload,
    );

    // POST /upload/presign  — generate presigned PUT URL (R2 only)
    this.router.post(
      "/presign",
      auth,
      validateBody(PresignDTO),
      this.uploadController.presign,
    );

    // DELETE /upload  — body: { key: "..." }
    this.router.delete("/", auth, this.uploadController.delete);
  };

  getRouter(): Router {
    return this.router;
  }
}
