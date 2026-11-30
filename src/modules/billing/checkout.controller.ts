import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { CheckoutService } from "./checkout.service";
import { VoucherCodeDTO } from "./dto/checkout.dto";
import { GetMyOrdersDTO } from "./dto/get-my-orders.dto";
import { PreviewVoucherDTO } from "./dto/preview-voucher.dto";
import { MyOrderService } from "./my-order.service";

@injectable()
export class CheckoutController {
  constructor(
    private readonly checkoutService: CheckoutService,
    private readonly myOrderService: MyOrderService,
  ) {}

  getMyOrders = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.myOrderService.getMyOrders(
      userId,
      req.validatedQuery as GetMyOrdersDTO,
    );
    res.status(200).send(result);
  });

  getMyOrder = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.myOrderService.getMyOrder(
      userId,
      String(req.params.publicId),
    );
    res.status(200).send(result);
  });

  getCheckoutOrder = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.checkoutService.getOrder(
      userId,
      String(req.params.publicId),
    );
    res.status(200).send(result);
  });

  previewVoucher = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.checkoutService.previewVoucher(
      userId,
      req.body as PreviewVoucherDTO,
    );
    res.status(200).send(result);
  });

  attachVoucher = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const body = req.body as VoucherCodeDTO;
    const result = await this.checkoutService.attachVoucher(
      userId,
      String(req.params.publicId),
      body.voucherCode,
    );
    res.status(200).send(result);
  });

  detachVoucher = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.checkoutService.detachVoucher(
      userId,
      String(req.params.publicId),
    );
    res.status(200).send(result);
  });

  startPayment = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.checkoutService.startPayment(
      userId,
      String(req.params.publicId),
    );
    res.status(200).send(result);
  });

  mockPay = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.checkoutService.mockPay(
      userId,
      String(req.params.publicId),
    );
    res.status(200).send(result);
  });
}
