import { describeDtoNull } from "../../../../test/dto-null";
import { CheckoutDTO, CreateCheckoutDTO, VoucherCodeDTO } from "./checkout.dto";

describeDtoNull({
  CheckoutDTO: {
    dto: CheckoutDTO,
    rejectsNull: ["voucherCode"],
    acceptsNull: [],
  },
  CreateCheckoutDTO: {
    dto: CreateCheckoutDTO,
    rejectsNull: ["voucherCode", "buyerName", "buyerEmail", "buyerPhone"],
    acceptsNull: [],
  },
  VoucherCodeDTO: {
    dto: VoucherCodeDTO,
    rejectsNull: ["voucherCode"],
    acceptsNull: [],
  },
});
