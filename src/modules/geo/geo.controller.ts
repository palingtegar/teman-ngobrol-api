import { ResolveRegionDTO } from "./dto/resolve-region.dto";
import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { GetCitiesDTO } from "./dto/get-cities.dto";
import { GetDistrictsDTO } from "./dto/get-districts.dto";
import { GetProvincesDTO } from "./dto/get-provinces.dto";
import { GetSubdistrictsDTO } from "./dto/get-subdistricts.dto";
import { GeoService } from "./geo.service";

@injectable()
export class GeoController {
  constructor(private readonly geoService: GeoService) {}

  getProvinces = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.geoService.getProvinces(
      req.validatedQuery as GetProvincesDTO,
    );
    res.status(200).send(result);
  });

  resolveRegion = asyncHandler(async (req: Request, res: Response) => {
    res
      .status(200)
      .send(
        await this.geoService.resolveRegion(
          req.validatedQuery as ResolveRegionDTO,
        ),
      );
  });

  getCities = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.geoService.getCities(
      req.validatedQuery as GetCitiesDTO,
    );
    res.status(200).send(result);
  });

  getDistricts = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.geoService.getDistricts(
      req.validatedQuery as GetDistrictsDTO,
    );
    res.status(200).send(result);
  });

  getSubdistricts = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.geoService.getSubdistricts(
      req.validatedQuery as GetSubdistrictsDTO,
    );
    res.status(200).send(result);
  });
}
