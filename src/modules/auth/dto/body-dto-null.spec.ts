import { describeDtoNull } from "../../../../test/dto-null";
import { CompleteRegistrationDTO } from "./complete-registration.dto";
import { RefreshTokenDTO } from "./refresh-token.dto";
import { VerifyLoginOtpDTO } from "./verify-login-otp.dto";
import { SetPinDTO, VerifyLoginPinDTO } from "./pin.dto";

describeDtoNull({
  RefreshTokenDTO: {
    dto: RefreshTokenDTO,
    rejectsNull: ["refreshToken"],
    acceptsNull: [],
  },
  VerifyLoginOtpDTO: {
    dto: VerifyLoginOtpDTO,
    rejectsNull: ["deviceId", "deviceLabel"],
    acceptsNull: [],
  },
  CompleteRegistrationDTO: {
    dto: CompleteRegistrationDTO,
    rejectsNull: ["deviceId", "deviceLabel"],
    acceptsNull: [],
  },
  VerifyLoginPinDTO: {
    dto: VerifyLoginPinDTO,
    rejectsNull: ["pinToken"],
    acceptsNull: [],
  },
  SetPinDTO: {
    dto: SetPinDTO,
    rejectsNull: ["currentPin", "policy"],
    acceptsNull: [],
  },
});
