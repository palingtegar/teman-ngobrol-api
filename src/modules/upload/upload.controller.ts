import { NextFunction, Request, Response } from "express";
import { t } from "../../i18n";
import { injectable } from "tsyringe";
import { PresignDTO } from "./dto/presign.dto";
import { UploadService } from "./upload.service";

@injectable()
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  upload = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const folder =
        typeof req.query.folder === "string" ? req.query.folder : undefined;
      const result = await this.uploadService.upload(
        req.file!,
        { folder },
        req.user?.id,
      );
      res.status(201).send(result);
    } catch (error) {
      next(error);
    }
  };

  presign = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { filename, contentType, folder } = req.body as PresignDTO;
      const result = await this.uploadService.presign({
        filename,
        contentType,
        folder,
      });
      res.status(200).send(result);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { key } = req.body as { key: string };
      if (!key) {
        res.status(400).send({
          code: "validation.keyRequired",
          message: t("validation.keyRequired"),
        });
        return;
      }
      await this.uploadService.delete(key, req.user!.id, req.user!.role);
      res.status(200).send({ message: t("upload.deleted") });
    } catch (error) {
      next(error);
    }
  };
}
