import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { CheckoutMerchandiseDTO } from "./dto/checkout-merchandise.dto";
import { CreateMerchandiseDTO } from "./dto/create-merchandise.dto";
import {
  GetAdminMerchandiseDTO,
  GetMerchandiseDTO,
} from "./dto/get-merchandise.dto";
import { UpdateMerchandiseDTO } from "./dto/update-merchandise.dto";
import { MerchandiseService } from "./merchandise.service";

@injectable()
export class MerchandiseController {
  constructor(private readonly merchandiseService: MerchandiseService) {}

  // ── Publik ───────────────────────────────────────────────────────────────

  getMerchandise = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.merchandiseService.getMerchandise(
      req.validatedQuery as GetMerchandiseDTO,
    );
    res.status(200).send(result);
  });

  getMerchandiseItem = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.merchandiseService.getMerchandiseItem(
      String(req.params.slug),
    );
    res.status(200).send(result);
  });

  getMerchandiseStats = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.merchandiseService.getMerchandiseStats();
    res.status(200).send(result);
  });

  getFeaturedMerchandise = asyncHandler(
    async (_req: Request, res: Response) => {
      const result = await this.merchandiseService.getFeaturedMerchandise();
      res.status(200).send(result);
    },
  );

  getMerchandiseCategories = asyncHandler(
    async (_req: Request, res: Response) => {
      const result = await this.merchandiseService.getMerchandiseCategories();
      res.status(200).send(result);
    },
  );

  // ── Pengguna login ───────────────────────────────────────────────────────

  checkoutMerchandise = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.merchandiseService.checkoutMerchandise(
      userId,
      req.body as CheckoutMerchandiseDTO,
    );
    res.status(201).send(result);
  });

  // ── Admin ────────────────────────────────────────────────────────────────

  getAdminMerchandise = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.merchandiseService.getAdminMerchandise(
      req.validatedQuery as GetAdminMerchandiseDTO,
    );
    res.status(200).send(result);
  });

  getAdminMerchandiseStats = asyncHandler(
    async (_req: Request, res: Response) => {
      const result = await this.merchandiseService.getAdminMerchandiseStats();
      res.status(200).send(result);
    },
  );

  getAdminMerchandiseItem = asyncHandler(
    async (req: Request, res: Response) => {
      const result = await this.merchandiseService.getAdminMerchandiseItem(
        Number(req.params.id),
      );
      res.status(200).send(result);
    },
  );

  createMerchandise = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.merchandiseService.createMerchandise(
      userId,
      req.body as CreateMerchandiseDTO,
    );
    res.status(201).send(result);
  });

  updateMerchandise = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.merchandiseService.updateMerchandise(
      Number(req.params.id),
      req.body as UpdateMerchandiseDTO,
    );
    res.status(200).send(result);
  });

  deleteMerchandise = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.merchandiseService.deleteMerchandise(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });
}
