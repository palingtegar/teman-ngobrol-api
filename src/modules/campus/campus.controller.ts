import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { CampusService } from "./campus.service";
import { CreateCampusDTO, UpdateCampusDTO } from "./dto/campus.dto";
import {
  GetAdminCampusesDTO,
  GetCampusShowcaseDTO,
} from "./dto/get-campuses.dto";

@injectable()
export class CampusController {
  constructor(private readonly campusService: CampusService) {}

  getCampusShowcase = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.getCampusShowcase(
      req.validatedQuery as GetCampusShowcaseDTO,
    );
    res.status(200).send(result);
  });

  getCampusBySlug = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.getCampusBySlug(
      String(req.params.slug),
    );
    res.status(200).send(result);
  });

  getAdminCampuses = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.getAdminCampuses(
      req.validatedQuery as GetAdminCampusesDTO,
    );
    res.status(200).send(result);
  });

  getAdminCampus = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.getAdminCampus(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });

  createCampus = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.createCampus(
      req.body as CreateCampusDTO,
    );
    res.status(201).send(result);
  });

  updateCampus = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.updateCampus(
      Number(req.params.id),
      req.body as UpdateCampusDTO,
    );
    res.status(200).send(result);
  });

  deleteCampus = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.campusService.deleteCampus(Number(req.params.id));
    res.status(200).send(result);
  });
}
