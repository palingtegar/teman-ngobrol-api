import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { AddressService } from "./address.service";
import { CreateAddressDTO, UpdateAddressDTO } from "./dto/address.dto";
import { GetAddressesDTO } from "./dto/get-addresses.dto";

@injectable()
export class AddressController {
  constructor(private readonly addressService: AddressService) {}

  getAddresses = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.addressService.getAddresses(
      userId,
      req.validatedQuery as GetAddressesDTO,
    );
    res.status(200).send(result);
  });

  getAddress = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.addressService.getAddress(
      userId,
      Number(req.params.id),
    );
    res.status(200).send(result);
  });

  createAddress = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.addressService.createAddress(
      userId,
      req.body as CreateAddressDTO,
    );
    res.status(201).send(result);
  });

  updateAddress = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.addressService.updateAddress(
      userId,
      Number(req.params.id),
      req.body as UpdateAddressDTO,
    );
    res.status(200).send(result);
  });

  deleteAddress = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.addressService.deleteAddress(
      userId,
      Number(req.params.id),
    );
    res.status(200).send(result);
  });
}
