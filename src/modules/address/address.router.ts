import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { AddressController } from "./address.controller";
import { CreateAddressDTO, UpdateAddressDTO } from "./dto/address.dto";
import { GetAddressesDTO } from "./dto/get-addresses.dto";

/**
 * Buku alamat pengguna (opsional di profile management), dipasang di `/addresses`.
 * Setiap rute butuh login dan otomatis dibatasi ke alamat milik user pemanggil.
 */
@autoInjectable()
export class AddressRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly addressController: AddressController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    this.router.use(auth);

    this.router.get(
      "/",
      validateQuery(GetAddressesDTO),
      this.addressController.getAddresses,
    );
    this.router.post(
      "/",
      validateBody(CreateAddressDTO),
      this.addressController.createAddress,
    );
    this.router.get(
      "/:id",
      validateIdParam(),
      this.addressController.getAddress,
    );
    this.router.patch(
      "/:id",
      validateIdParam(),
      validateBody(UpdateAddressDTO),
      this.addressController.updateAddress,
    );
    this.router.delete(
      "/:id",
      validateIdParam(),
      this.addressController.deleteAddress,
    );
  };

  getRouter(): Router {
    return this.router;
  }
}
