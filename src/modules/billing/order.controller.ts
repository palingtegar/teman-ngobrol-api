import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { GetOrdersDTO } from "./dto/get-orders.dto";
import { OrderService } from "./order.service";

@injectable()
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  getOrders = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.orderService.getOrders(
      req.validatedQuery as GetOrdersDTO,
    );
    res.status(200).send(result);
  });

  getOrderStats = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.orderService.getOrderStats();
    res.status(200).send(result);
  });

  getOrder = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.orderService.getOrder(Number(req.params.id));
    res.status(200).send(result);
  });

  getOrderByPublicId = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.orderService.getOrderByPublicId(
      String(req.params.publicId),
    );
    res.status(200).send(result);
  });

  cancelOrder = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.orderService.cancelOrder(
      Number(req.params.id),
      userId,
    );
    res.status(200).send(result);
  });

  reissueInvoice = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.orderService.reissueInvoice(
      Number(req.params.id),
      userId,
    );
    res.status(201).send(result);
  });
}
