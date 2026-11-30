import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { DiscountService } from "./discount.service";
import {
  CreateDiscountDTO,
  DiscountTargetsDTO,
  UpdateDiscountDTO,
} from "./dto/discount.dto";
import { GetDiscountsDTO } from "./dto/get-discounts.dto";
import { GetVoucherRedemptionsDTO } from "./dto/get-voucher-redemptions.dto";
import { GetVouchersDTO } from "./dto/get-vouchers.dto";
import { CreateVoucherDTO, UpdateVoucherDTO } from "./dto/voucher.dto";
import { PromotionOverviewService } from "./promotion-overview.service";
import { VoucherService } from "./voucher.service";

@injectable()
export class DiscountController {
  constructor(private readonly discountService: DiscountService) {}

  getDiscounts = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.discountService.getDiscounts(
      req.validatedQuery as GetDiscountsDTO,
    );
    res.status(200).send(result);
  });

  getDiscount = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.discountService.getDiscount(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });

  createDiscount = asyncHandler(async (req: Request, res: Response) => {
    const { id: actorId } = requireAuthUser(req);
    const result = await this.discountService.createDiscount(
      req.body as CreateDiscountDTO,
      actorId,
    );
    res.status(201).send(result);
  });

  updateDiscount = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.discountService.updateDiscount(
      Number(req.params.id),
      req.body as UpdateDiscountDTO,
    );
    res.status(200).send(result);
  });

  updateDiscountTargets = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.discountService.updateDiscountTargets(
      Number(req.params.id),
      req.body as DiscountTargetsDTO,
    );
    res.status(200).send(result);
  });

  deleteDiscount = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.discountService.deleteDiscount(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });
}

@injectable()
export class VoucherController {
  constructor(private readonly voucherService: VoucherService) {}

  getVouchers = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.voucherService.getVouchers(
      req.validatedQuery as GetVouchersDTO,
    );
    res.status(200).send(result);
  });

  getVoucher = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.voucherService.getVoucher(Number(req.params.id));
    res.status(200).send(result);
  });

  getVoucherRedemptions = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.voucherService.getVoucherRedemptions(
      Number(req.params.id),
      req.validatedQuery as GetVoucherRedemptionsDTO,
    );
    res.status(200).send(result);
  });

  getVoucherByCode = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.voucherService.getVoucherByCode(
      String(req.params.code),
    );
    res.status(200).send(result);
  });

  createVoucher = asyncHandler(async (req: Request, res: Response) => {
    const { id: actorId } = requireAuthUser(req);
    const result = await this.voucherService.createVoucher(
      req.body as CreateVoucherDTO,
      actorId,
    );
    res.status(201).send(result);
  });

  updateVoucher = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.voucherService.updateVoucher(
      Number(req.params.id),
      req.body as UpdateVoucherDTO,
    );
    res.status(200).send(result);
  });

  deleteVoucher = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.voucherService.deleteVoucher(
      Number(req.params.id),
    );
    res.status(200).send(result);
  });
}

@injectable()
export class PromotionController {
  constructor(
    private readonly promotionOverviewService: PromotionOverviewService,
  ) {}

  getOverview = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.promotionOverviewService.getOverview();
    res.status(200).send(result);
  });
}
