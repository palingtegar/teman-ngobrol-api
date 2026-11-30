import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { PayService } from "./pay.service";

@injectable()
export class PayController {
  constructor(private readonly payService: PayService) {}

  getPayOrder = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.payService.get(String(req.params.publicId));
    res.status(200).send(result);
  });

  startPayOrder = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.payService.start(String(req.params.publicId));
    res.status(200).send(result);
  });

  mockPayOrder = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.payService.mockPay(String(req.params.publicId));
    res.status(200).send(result);
  });
}
