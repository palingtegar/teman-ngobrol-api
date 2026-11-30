import { Request, Response } from "express";
import { t } from "../../i18n";
import { injectable } from "tsyringe";
import { env } from "../../config";
import { ApiError } from "../../utils/api-error";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import {
  clearAuthCookies,
  sendAuthResult,
  setAuthCookies,
} from "../../utils/auth-response";
import { isMobileClient } from "../../utils/client-platform";
import { AuthService, LoginResult } from "./auth.service";
import { DeviceService } from "./device.service";
import { CompleteRegistrationDTO } from "./dto/complete-registration.dto";
import { IdentifyDTO } from "./dto/identify.dto";
import {
  ForgotPinDTO,
  RemovePinDTO,
  ResetPinDTO,
  ResetPinWithTokenDTO,
  SetPinDTO,
  UpdatePinPolicyDTO,
  VerifyLoginPinDTO,
  VerifyLoginResetCodeDTO,
  VerifyResetPinCodeDTO,
} from "./dto/pin.dto";
import { RefreshTokenDTO } from "./dto/refresh-token.dto";
import { ResendOtpDTO } from "./dto/resend-otp.dto";
import { LoginPasswordDTO } from "./dto/login-password.dto";
import { VerifyLoginOtpDTO } from "./dto/verify-login-otp.dto";
import { VerifyRegisterOtpDTO } from "./dto/verify-register-otp.dto";
import { GoogleAuthService } from "./google-auth.service";
import { PasswordService } from "./password.service";
import { PinService } from "./pin.service";
import { SetPasswordDTO } from "./dto/password.dto";
import { AuthMeta, SessionService } from "./session.service";

const REFRESH_COOKIE_PATH = "/api/v1/auth";
const PIN_TOKEN_COOKIE = "pinToken";
const PIN_TOKEN_COOKIE_MAX_AGE = 5 * 60 * 1000;

@injectable()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly pinService: PinService,
    private readonly passwordService: PasswordService,
    private readonly deviceService: DeviceService,
    private readonly googleAuthService: GoogleAuthService,
  ) {}

  private getMeta = (req: Request): AuthMeta => ({
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"],
  });

  // Hasil login bisa dua bentuk: token (selesai) atau tantangan PIN.
  // Tantangan PIN: web dapat cookie httpOnly `pinToken` (+ body tanpa token),
  // mobile dapat pinToken di body.
  private sendLoginResult = (
    req: Request,
    res: Response,
    status: number,
    result: LoginResult,
  ) => {
    if (result.pinRequired) {
      if (isMobileClient(req)) {
        res.status(200).send({ pinRequired: true, pinToken: result.pinToken });
        return;
      }
      this.setPinTokenCookie(res, result.pinToken);
      res.status(200).send({ pinRequired: true });
      return;
    }

    // pinRequired: false ikut di body supaya client bisa branching seragam
    const { accessToken, refreshToken, ...user } = result;
    if (!isMobileClient(req)) {
      res.clearCookie(PIN_TOKEN_COOKIE, { path: REFRESH_COOKIE_PATH });
    }
    sendAuthResult(
      req,
      res,
      status,
      { accessToken, refreshToken },
      user,
      REFRESH_COOKIE_PATH,
    );
  };

  private setPinTokenCookie = (res: Response, pinToken: string) => {
    const isProd = process.env.NODE_ENV === "production";
    res.cookie(PIN_TOKEN_COOKIE, pinToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "strict" : "lax",
      maxAge: PIN_TOKEN_COOKIE_MAX_AGE,
      path: REFRESH_COOKIE_PATH,
    });
  };

  private readPinToken = (req: Request): string => {
    const token =
      (req.body as { pinToken?: string })?.pinToken ??
      req.cookies?.[PIN_TOKEN_COOKIE];
    if (!token) throw new ApiError("auth.pin.tokenMissing", 401);
    return token;
  };

  // ── Identify & registrasi ───────────────────────────────────────────────

  identify = asyncHandler(async (req: Request, res: Response) => {
    const { email } = req.body as IdentifyDTO;
    res.status(200).send(await this.authService.identify(email));
  });

  resendOtp = asyncHandler(async (req: Request, res: Response) => {
    const { email, purpose } = req.body as ResendOtpDTO;
    res.status(200).send(await this.authService.resendOtp(email, purpose));
  });

  passwordOption = asyncHandler(async (req: Request, res: Response) => {
    const { email } = req.body as IdentifyDTO;
    res.status(200).send(await this.authService.passwordOption(email));
  });

  verifyRegisterOtp = asyncHandler(async (req: Request, res: Response) => {
    const { email, code } = req.body as VerifyRegisterOtpDTO;
    res.status(200).send(await this.authService.verifyRegisterOtp(email, code));
  });

  completeRegistration = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.authService.completeRegistration(
      req.body as CompleteRegistrationDTO,
      this.getMeta(req),
    );
    this.sendLoginResult(req, res, 201, { pinRequired: false, ...result });
  });

  // ── Login: OTP → [PIN] ──────────────────────────────────────────────────

  verifyLoginOtp = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.authService.verifyLoginOtp(
      req.body as VerifyLoginOtpDTO,
      this.getMeta(req),
    );
    this.sendLoginResult(req, res, 200, result);
  });

  loginWithPassword = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.authService.loginWithPassword(
      req.body as LoginPasswordDTO,
      this.getMeta(req),
    );
    this.sendLoginResult(req, res, 200, result);
  });

  verifyLoginPin = asyncHandler(async (req: Request, res: Response) => {
    const { pin } = req.body as VerifyLoginPinDTO;
    const result = await this.authService.verifyLoginPin(
      this.readPinToken(req),
      pin,
      this.getMeta(req),
    );
    this.sendLoginResult(req, res, 200, { pinRequired: false, ...result });
  });

  forgotPin = asyncHandler(async (req: Request, res: Response) => {
    req.body as ForgotPinDTO;
    res
      .status(200)
      .send(await this.authService.forgotPin(this.readPinToken(req)));
  });

  verifyResetPinCode = asyncHandler(async (req: Request, res: Response) => {
    const { code } = req.body as VerifyLoginResetCodeDTO;
    res
      .status(200)
      .send(
        await this.authService.verifyResetPinCode(this.readPinToken(req), code),
      );
  });

  resetPin = asyncHandler(async (req: Request, res: Response) => {
    const { resetToken, newPin } = req.body as ResetPinDTO;
    const result = await this.authService.resetPin(
      this.readPinToken(req),
      resetToken,
      newPin,
      this.getMeta(req),
    );
    this.sendLoginResult(req, res, 200, { pinRequired: false, ...result });
  });

  // ── Sesi ────────────────────────────────────────────────────────────────

  refreshToken = asyncHandler(async (req: Request, res: Response) => {
    const refreshToken =
      (req.body as Partial<RefreshTokenDTO>).refreshToken ??
      req.cookies?.refreshToken;
    if (!refreshToken) {
      res.status(401).send({
        code: "auth.session.refreshMissing",
        message: t("auth.session.refreshMissing"),
      });
      return;
    }

    const tokens = await this.sessionService.refreshToken(
      refreshToken,
      this.getMeta(req),
    );
    sendAuthResult(
      req,
      res,
      200,
      tokens,
      { message: t("auth.session.refreshed") },
      REFRESH_COOKIE_PATH,
    );
  });

  logout = asyncHandler(async (req: Request, res: Response) => {
    const refreshToken =
      (req.body as Partial<RefreshTokenDTO>)?.refreshToken ??
      req.cookies?.refreshToken;
    if (refreshToken) {
      await this.sessionService.logout(refreshToken);
    }
    clearAuthCookies(req, res, REFRESH_COOKIE_PATH);
    res.status(200).send({ message: t("auth.session.loggedOut") });
  });

  getSessions = asyncHandler(async (req: Request, res: Response) => {
    const { id, familyId } = requireAuthUser(req);
    res.status(200).json(await this.sessionService.getSessions(id, familyId));
  });

  revokeSession = asyncHandler(async (req: Request, res: Response) => {
    const { id, familyId } = requireAuthUser(req);
    res
      .status(200)
      .json(
        await this.sessionService.revokeSession(
          id,
          Number(req.params.sessionId),
          familyId,
        ),
      );
  });

  revokeOtherSessions = asyncHandler(async (req: Request, res: Response) => {
    const { id, familyId } = requireAuthUser(req);
    res
      .status(200)
      .json(await this.sessionService.revokeOtherSessions(id, familyId));
  });

  // ── PIN (butuh JWT) ─────────────────────────────────────────────────────

  getPasswordStatus = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    res.status(200).json(await this.passwordService.getStatus(id));
  });

  setPassword = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    res
      .status(200)
      .send(
        await this.passwordService.setPassword(id, req.body as SetPasswordDTO),
      );
  });

  forgotPinInSession = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    res.status(200).send(await this.authService.forgotPinForUser(id));
  });

  verifyResetPinCodeInSession = asyncHandler(
    async (req: Request, res: Response) => {
      const { id, familyId } = requireAuthUser(req);
      const { code } = req.body as VerifyResetPinCodeDTO;
      res
        .status(200)
        .send(
          await this.authService.verifyResetPinCodeForUser(id, familyId, code),
        );
    },
  );

  resetPinInSession = asyncHandler(async (req: Request, res: Response) => {
    const { id, familyId } = requireAuthUser(req);
    const { resetToken, newPin } = req.body as ResetPinWithTokenDTO;
    res
      .status(200)
      .send(
        await this.authService.resetPinForUser(
          id,
          familyId,
          resetToken,
          newPin,
        ),
      );
  });

  getPinStatus = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    res.status(200).json(await this.pinService.getStatus(id));
  });

  setPin = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    const { pin, currentPin, policy } = req.body as SetPinDTO;
    res
      .status(200)
      .send(await this.pinService.setPin(id, pin, currentPin, policy));
  });

  removePin = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    const { pin } = req.body as RemovePinDTO;
    res.status(200).send(await this.pinService.removePin(id, pin));
  });

  updatePinPolicy = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    const { pin, policy } = req.body as UpdatePinPolicyDTO;
    res.status(200).send(await this.pinService.updatePolicy(id, pin, policy));
  });

  // ── Device tepercaya (butuh JWT) ────────────────────────────────────────

  getDevices = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    const currentDeviceId =
      typeof req.query.deviceId === "string" ? req.query.deviceId : undefined;
    res.status(200).json(await this.deviceService.list(id, currentDeviceId));
  });

  revokeDevice = asyncHandler(async (req: Request, res: Response) => {
    const { id } = requireAuthUser(req);
    res
      .status(200)
      .json(await this.deviceService.revoke(id, Number(req.params.id)));
  });

  // ── Google OAuth ────────────────────────────────────────────────────────

  googleLogin = asyncHandler(async (_req: Request, res: Response) => {
    res.redirect(this.googleAuthService.getAuthUrl());
  });

  // Sengaja tanpa asyncHandler: kegagalan harus redirect balik ke halaman
  // login dengan pesan error, bukan diteruskan ke error middleware.
  googleCallback = async (req: Request, res: Response) => {
    const frontendUrl = env().FRONTEND_URL ?? "http://localhost:3004";

    try {
      const code = req.query.code as string | undefined;
      const state = req.query.state as string | undefined;
      if (!code) throw new ApiError("auth.google.codeMissing", 400);
      if (!state) throw new ApiError("auth.google.stateMissing", 400);

      this.googleAuthService.verifyState(state);

      const user = await this.googleAuthService.getOrCreateUser(code);
      const result = await this.authService.loginWithProvider(
        user,
        this.getMeta(req),
      );

      // Redirect browser murni → selalu cookie, tanpa cek isMobileClient.
      if (result.pinRequired) {
        this.setPinTokenCookie(res, result.pinToken);
        res.redirect(
          new URL("/auth/google/callback?step=pin", frontendUrl).toString(),
        );
        return;
      }

      const { accessToken, refreshToken } = result;
      setAuthCookies(res, { accessToken, refreshToken }, REFRESH_COOKIE_PATH);
      res.redirect(new URL("/auth/google/callback", frontendUrl).toString());
    } catch {
      res.redirect(
        new URL("/login?error=google_auth_failed", frontendUrl).toString(),
      );
    }
  };
}
