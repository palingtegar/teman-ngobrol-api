import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { GetCitiesDTO } from "./dto/get-cities.dto";
import { GetDistrictsDTO } from "./dto/get-districts.dto";
import { GetProvincesDTO } from "./dto/get-provinces.dto";
import { GetSubdistrictsDTO } from "./dto/get-subdistricts.dto";
import { ResolveRegionDTO } from "./dto/resolve-region.dto";
import { GeoController } from "./geo.controller";

@autoInjectable()
export class GeoRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly geoController: GeoController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);

    // Nama wilayah dari Google Maps -> id rantai wilayah kita (pengisi awal form alamat).
    this.router.get(
      "/resolve",
      auth,
      validateQuery(ResolveRegionDTO),
      this.geoController.resolveRegion,
    );
    this.router.get(
      "/provinces",
      auth,
      validateQuery(GetProvincesDTO),
      this.geoController.getProvinces,
    );
    this.router.get(
      "/cities",
      auth,
      validateQuery(GetCitiesDTO),
      this.geoController.getCities,
    );
    this.router.get(
      "/districts",
      auth,
      validateQuery(GetDistrictsDTO),
      this.geoController.getDistricts,
    );
    this.router.get(
      "/subdistricts",
      auth,
      validateQuery(GetSubdistrictsDTO),
      this.geoController.getSubdistricts,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
