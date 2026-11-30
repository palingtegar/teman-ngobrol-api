import { Router } from "express";
import { t } from "../../i18n";
import rateLimit from "express-rate-limit";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { AuthController } from "./auth.controller";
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
import { SetPasswordDTO } from "./dto/password.dto";
import { ResendOtpDTO } from "./dto/resend-otp.dto";
import { LoginPasswordDTO } from "./dto/login-password.dto";
import { VerifyLoginOtpDTO } from "./dto/verify-login-otp.dto";
import { VerifyRegisterOtpDTO } from "./dto/verify-register-otp.dto";

// Rate limiter in-memory per IP — dimatikan saat test supaya integration
// test (semua request dari 127.0.0.1) tidak kena limit di tengah jalan.
const isTest = () => process.env.NODE_ENV === "test";

// Verifikasi kredensial (OTP / PIN): brute-force protection lapis pertama,
// lapis kedua ada di OTP maxAttempts dan lockout PIN per user.
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: () => ({
    code: "errors.tooManyVerifyAttempts",
    message: t("errors.tooManyVerifyAttempts"),
  }),
});

// Pengiriman OTP: batasi biaya email & spam ke inbox orang lain.
// Produksi 10/jam per IP; di luar produksi 50 supaya uji coba emailer tidak
// terhenti. Bisa diganti lewat OTP_RATE_LIMIT_MAX.
const otpMax =
  Number(process.env.OTP_RATE_LIMIT_MAX) ||
  (process.env.NODE_ENV === "production" ? 10 : 50);
const otpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: otpMax,
  skip: isTest,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: () => ({
    code: "errors.tooManyOtpRequests",
    message: t("errors.tooManyOtpRequests"),
  }),
});

// Cek opsi password (tanpa email): lebih longgar dari verifikasi karena dipanggil
// saat mengetik, tetapi tetap dibatasi karena memberi petunjuk status akun.
const lookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: () => ({
    code: "errors.tooManyVerifyAttempts",
    message: t("errors.tooManyVerifyAttempts"),
  }),
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: () => ({
    code: "errors.tooManyTokenRequests",
    message: t("errors.tooManyTokenRequests"),
  }),
});

/**
 * @openapi
 * components:
 *   schemas:
 *     DeviceInfo:
 *       type: object
 *       description: Identitas device buatan client. Opsional, tapi tanpa ini device tidak pernah dianggap tepercaya.
 *       properties:
 *         deviceId: { type: string, maxLength: 191, example: "8f1c2e4a-..." }
 *         deviceLabel: { type: string, maxLength: 255, example: "iPhone 15 — Safari" }
 *     LoginResult:
 *       oneOf:
 *         - type: object
 *           description: Login selesai. Web menerima token via cookie httpOnly, mobile (header x-client-platform=mobile) di body.
 *           properties:
 *             pinRequired: { type: boolean, example: false }
 *             accessToken: { type: string }
 *             refreshToken: { type: string }
 *         - type: object
 *           description: OTP benar tapi PIN diminta. Lanjutkan ke /auth/login/pin/verify. Web menerima pinToken via cookie, mobile di body.
 *           properties:
 *             pinRequired: { type: boolean, example: true }
 *             pinToken: { type: string }
 */
@autoInjectable()
export class AuthRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly authController: AuthController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);

    // ── Identify & registrasi ─────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/password-option:
     *   post:
     *     tags: [Auth]
     *     summary: Apakah email ini bisa masuk dengan password? Tidak mengirim email.
     *     description: true hanya bila akun ada, aktif, dan punya password. Tidak membedakan belum terdaftar dari terdaftar tanpa password. Dibatasi 30 per 15 menit per IP.
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema:
     *             type: object
     *             required: [email]
     *             properties: { email: { type: string, format: email } }
     *     responses:
     *       200:
     *         description: Hasil
     *         content:
     *           application/json:
     *             schema:
     *               type: object
     *               properties: { available: { type: boolean } }
     *       429: { description: Terlalu banyak permintaan }
     */
    this.router.post(
      "/password-option",
      lookupLimiter,
      validateBody(IdentifyDTO),
      this.authController.passwordOption,
    );

    /**
     * @openapi
     * /api/v1/auth/identify:
     *   post:
     *     tags: [Auth]
     *     summary: Langkah pertama semua alur. Kirim OTP ke email dan beri tahu mode berikutnya.
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [email], properties: { email: { type: string, format: email } } }
     *     responses:
     *       200:
     *         description: OTP terkirim
     *         content:
     *           application/json:
     *             schema: { type: object, properties: { mode: { type: string, enum: [LOGIN, REGISTER] } } }
     *       403: { description: Akun ditangguhkan / tidak aktif }
     *       429: { description: Terlalu banyak permintaan OTP }
     */
    this.router.post(
      "/identify",
      otpLimiter,
      validateBody(IdentifyDTO),
      this.authController.identify,
    );

    /**
     * @openapi
     * /api/v1/auth/otp/resend:
     *   post:
     *     tags: [Auth]
     *     summary: Kirim ulang OTP REGISTER atau LOGIN (cooldown 60 detik)
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [email, purpose], properties: { email: { type: string, format: email }, purpose: { type: string, enum: [REGISTER, LOGIN] } } }
     *     responses:
     *       200: { description: "Dikirim (respons selalu sama, tidak membocorkan status akun)" }
     *       429: { description: Masih cooldown }
     */
    this.router.post(
      "/otp/resend",
      otpLimiter,
      validateBody(ResendOtpDTO),
      this.authController.resendOtp,
    );

    /**
     * @openapi
     * /api/v1/auth/register/verify-otp:
     *   post:
     *     tags: [Auth]
     *     summary: Verifikasi OTP pendaftaran, dapatkan registrationToken (15 menit)
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [email, code], properties: { email: { type: string, format: email }, code: { type: string, example: "123456" } } }
     *     responses:
     *       200:
     *         description: Berhasil
     *         content:
     *           application/json:
     *             schema: { type: object, properties: { registrationToken: { type: string }, fullName: { type: string, nullable: true } } }
     *       400: { description: OTP salah / kadaluarsa }
     *       403: { description: Akun ditangguhkan }
     */
    this.router.post(
      "/register/verify-otp",
      verifyLimiter,
      validateBody(VerifyRegisterOtpDTO),
      this.authController.verifyRegisterOtp,
    );

    /**
     * @openapi
     * /api/v1/auth/register/complete:
     *   post:
     *     tags: [Auth]
     *     summary: Selesaikan pendaftaran (nama, password, konfirmasi). Langsung login.
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema:
     *             allOf:
     *               - $ref: '#/components/schemas/DeviceInfo'
     *               - type: object
     *                 required: [registrationToken, fullName, password, passwordConfirmation]
     *                 properties: { registrationToken: { type: string }, fullName: { type: string, minLength: 2, maxLength: 100 }, password: { type: string, minLength: 8, maxLength: 128 }, passwordConfirmation: { type: string } }
     *     responses:
     *       201:
     *         description: Dibuat
     *         content:
     *           application/json:
     *             schema: { $ref: '#/components/schemas/LoginResult' }
     *       400: { description: Password dan konfirmasi tidak sama }
     *       401: { description: registrationToken invalid / kadaluarsa }
     */
    this.router.post(
      "/register/complete",
      validateBody(CompleteRegistrationDTO),
      this.authController.completeRegistration,
    );

    // ── Login ─────────────────────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/login/verify-otp:
     *   post:
     *     tags: [Auth]
     *     summary: Login dengan OTP dari /identify. Bisa berakhir di token atau tantangan PIN.
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema:
     *             allOf:
     *               - $ref: '#/components/schemas/DeviceInfo'
     *               - type: object
     *                 required: [email, code]
     *                 properties: { email: { type: string, format: email }, code: { type: string } }
     *     responses:
     *       200:
     *         description: Berhasil
     *         content:
     *           application/json:
     *             schema: { $ref: '#/components/schemas/LoginResult' }
     *       400: { description: OTP salah / kadaluarsa }
     *       403: { description: Akun tidak aktif }
     */
    this.router.post(
      "/login/verify-otp",
      verifyLimiter,
      validateBody(VerifyLoginOtpDTO),
      this.authController.verifyLoginOtp,
    );

    /**
     * @openapi
     * /api/v1/auth/login/password:
     *   post:
     *     tags: [Auth]
     *     summary: Login cadangan dengan password bila OTP tidak sampai. Berbagi batas gagal masuk dengan OTP.
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema:
     *             allOf:
     *               - $ref: '#/components/schemas/DeviceInfo'
     *               - type: object
     *                 required: [email, password]
     *                 properties: { email: { type: string, format: email }, password: { type: string } }
     *     responses:
     *       200:
     *         description: Berhasil (token atau tantangan PIN)
     *         content:
     *           application/json:
     *             schema: { $ref: '#/components/schemas/LoginResult' }
     *       401: { description: Email atau password salah (pesan sama untuk semua sebab) }
     *       403: { description: Akun tidak aktif }
     *       429: { description: Terlalu banyak gagal masuk, terkunci sementara }
     */
    this.router.post(
      "/login/password",
      verifyLimiter,
      validateBody(LoginPasswordDTO),
      this.authController.loginWithPassword,
    );

    /**
     * @openapi
     * /api/v1/auth/login/pin/verify:
     *   post:
     *     tags: [Auth]
     *     summary: Lapisan kedua. pinToken dari body (mobile) atau cookie (web).
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [pin], properties: { pinToken: { type: string }, pin: { type: string, example: "482913" } } }
     *     responses:
     *       200:
     *         description: Berhasil
     *         content:
     *           application/json:
     *             schema: { $ref: '#/components/schemas/LoginResult' }
     *       401: { description: PIN salah (sisa percobaan di pesan) / pinToken invalid }
     *       423: { description: PIN terkunci 15 menit setelah 5x salah }
     */
    this.router.post(
      "/login/pin/verify",
      verifyLimiter,
      validateBody(VerifyLoginPinDTO),
      this.authController.verifyLoginPin,
    );

    /**
     * @openapi
     * /api/v1/auth/login/pin/forgot:
     *   post:
     *     tags: [Auth]
     *     summary: Lupa PIN di tengah login. Kirim OTP RESET_PIN ke email.
     *     requestBody:
     *       content:
     *         application/json:
     *           schema: { type: object, properties: { pinToken: { type: string } } }
     *     responses:
     *       200: { description: OTP terkirim }
     *       429: { description: Cooldown 60 detik }
     */
    this.router.post(
      "/login/pin/forgot",
      otpLimiter,
      validateBody(ForgotPinDTO),
      this.authController.forgotPin,
    );

    /**
     * @openapi
     * /api/v1/auth/login/pin/reset/verify:
     *   post:
     *     tags: [Auth]
     *     summary: Reset PIN saat login, langkah 1. Verifikasi kode OTP RESET_PIN, dapat resetToken (5 menit).
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [code], properties: { pinToken: { type: string }, code: { type: string, minLength: 6, maxLength: 6 } } }
     *     responses:
     *       200: { description: "{ resetToken }" }
     *       400: { description: Kode salah atau kedaluwarsa }
     *       401: { description: pinToken tidak valid }
     */
    this.router.post(
      "/login/pin/reset/verify",
      verifyLimiter,
      validateBody(VerifyLoginResetCodeDTO),
      this.authController.verifyResetPinCode,
    );

    /**
     * @openapi
     * /api/v1/auth/login/pin/reset:
     *   post:
     *     tags: [Auth]
     *     summary: Reset PIN saat login, langkah 2. PIN baru dengan resetToken, cabut semua sesi & device lain, lalu login.
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [resetToken, newPin], properties: { pinToken: { type: string }, resetToken: { type: string }, newPin: { type: string } } }
     *     responses:
     *       200:
     *         description: Berhasil
     *         content:
     *           application/json:
     *             schema: { $ref: '#/components/schemas/LoginResult' }
     *       400: { description: PIN terlalu lemah }
     *       401: { description: pinToken atau resetToken tidak valid }
     */
    this.router.post(
      "/login/pin/reset",
      verifyLimiter,
      validateBody(ResetPinDTO),
      this.authController.resetPin,
    );

    // ── Sesi ──────────────────────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/refresh-token:
     *   post:
     *     tags: [Auth]
     *     summary: Rotasi refresh token (body untuk mobile, cookie untuk web)
     *     requestBody:
     *       content:
     *         application/json:
     *           schema: { type: object, properties: { refreshToken: { type: string } } }
     *     responses:
     *       200: { description: Token baru }
     *       401: { description: Token invalid / reuse terdeteksi (seluruh family dicabut) }
     *       409: { description: "Sudah di-refresh tab lain, retry dengan cookie terbaru" }
     */
    this.router.post(
      "/refresh-token",
      refreshLimiter,
      validateBody(RefreshTokenDTO),
      this.authController.refreshToken,
    );

    /**
     * @openapi
     * /api/v1/auth/logout:
     *   post:
     *     tags: [Auth]
     *     summary: Cabut refresh token saat ini dan hapus cookie
     *     responses:
     *       200: { description: Selalu sukses }
     */
    this.router.post("/logout", this.authController.logout);

    /**
     * @openapi
     * /api/v1/auth/sessions:
     *   get:
     *     tags: [Auth]
     *     summary: Sesi aktif (satu per family), isCurrent menandai sesi ini
     *     security: [{ bearerAuth: [] }]
     *     responses:
     *       200: { description: Daftar sesi }
     */
    this.router.get("/sessions", auth, this.authController.getSessions);

    /**
     * @openapi
     * /api/v1/auth/sessions/others:
     *   delete:
     *     tags: [Auth]
     *     summary: Cabut semua sesi kecuali sesi ini
     *     security: [{ bearerAuth: [] }]
     *     responses:
     *       200: { description: Dicabut }
     */
    this.router.delete(
      "/sessions/others",
      auth,
      this.authController.revokeOtherSessions,
    );

    /**
     * @openapi
     * /api/v1/auth/sessions/{sessionId}:
     *   delete:
     *     tags: [Auth]
     *     summary: Cabut satu sesi (seluruh family-nya). Tidak bisa sesi sendiri.
     *     security: [{ bearerAuth: [] }]
     *     parameters: [{ in: path, name: sessionId, required: true, schema: { type: integer } }]
     *     responses:
     *       200: { description: Dicabut }
     *       400: { description: Sesi saat ini }
     *       404: { description: Tidak ditemukan }
     */
    this.router.delete(
      "/sessions/:sessionId",
      auth,
      validateIdParam("sessionId"),
      this.authController.revokeSession,
    );

    // ── Password ──────────────────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/password/status:
     *   get:
     *     tags: [Password]
     *     summary: Apakah akun ini sudah punya password?
     *     security: [{ bearerAuth: [] }]
     *     responses:
     *       200: { description: "{ enabled: boolean }" }
     */
    this.router.get(
      "/password/status",
      auth,
      this.authController.getPasswordStatus,
    );

    /**
     * @openapi
     * /api/v1/auth/password/set:
     *   post:
     *     tags: [Password]
     *     summary: Buat password (cukup sesi login) atau ganti password (butuh currentPassword)
     *     security: [{ bearerAuth: [] }]
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [password, passwordConfirmation], properties: { currentPassword: { type: string, description: "Wajib bila akun sudah punya password" }, password: { type: string, minLength: 8, maxLength: 128 }, passwordConfirmation: { type: string } } }
     *     responses:
     *       200: { description: "Password dibuat / diubah, email pemberitahuan dikirim" }
     *       400: { description: Konfirmasi tidak sama, currentPassword kosong, atau password baru sama dengan yang lama }
     *       401: { description: currentPassword salah }
     */
    this.router.post(
      "/password/set",
      auth,
      verifyLimiter,
      validateBody(SetPasswordDTO),
      this.authController.setPassword,
    );

    // ── PIN ───────────────────────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/pin/forgot:
     *   post:
     *     tags: [PIN]
     *     summary: Lupa PIN dari sesi login. Kirim kode OTP RESET_PIN ke email (cooldown 60 detik).
     *     security: [{ bearerAuth: [] }]
     *     responses:
     *       200: { description: Kode terkirim }
     *       400: { description: PIN belum aktif }
     *       429: { description: Cooldown }
     */
    this.router.post(
      "/pin/forgot",
      auth,
      otpLimiter,
      this.authController.forgotPinInSession,
    );

    /**
     * @openapi
     * /api/v1/auth/pin/reset/verify:
     *   post:
     *     tags: [PIN]
     *     summary: Reset PIN dari sesi login, langkah 1. Verifikasi kode OTP RESET_PIN, dapat resetToken (5 menit, terikat sesi).
     *     security: [{ bearerAuth: [] }]
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [code], properties: { code: { type: string, minLength: 6, maxLength: 6 } } }
     *     responses:
     *       200: { description: "{ resetToken }" }
     *       400: { description: Kode salah atau PIN belum aktif }
     */
    this.router.post(
      "/pin/reset/verify",
      auth,
      verifyLimiter,
      validateBody(VerifyResetPinCodeDTO),
      this.authController.verifyResetPinCodeInSession,
    );

    /**
     * @openapi
     * /api/v1/auth/pin/reset:
     *   post:
     *     tags: [PIN]
     *     summary: Reset PIN dari sesi login, langkah 2. PIN baru dengan resetToken. Sesi lain dikeluarkan, sesi ini tetap.
     *     security: [{ bearerAuth: [] }]
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [resetToken, newPin], properties: { resetToken: { type: string }, newPin: { type: string, pattern: "^\\d{6}$" } } }
     *     responses:
     *       200: { description: PIN direset }
     *       400: { description: PIN terlalu lemah }
     *       401: { description: resetToken tidak valid atau kedaluwarsa }
     */
    this.router.post(
      "/pin/reset",
      auth,
      verifyLimiter,
      validateBody(ResetPinWithTokenDTO),
      this.authController.resetPinInSession,
    );

    /**
     * @openapi
     * /api/v1/auth/pin/status:
     *   get:
     *     tags: [PIN]
     *     summary: Status PIN akun
     *     security: [{ bearerAuth: [] }]
     *     responses:
     *       200:
     *         description: Berhasil
     *         content:
     *           application/json:
     *             schema: { type: object, properties: { enabled: { type: boolean }, policy: { type: string, enum: [ALWAYS, NEW_DEVICE] }, lockedUntil: { type: string, format: date-time, nullable: true } } }
     */
    this.router.get("/pin/status", auth, this.authController.getPinStatus);

    /**
     * @openapi
     * /api/v1/auth/pin/set:
     *   post:
     *     tags: [PIN]
     *     summary: Aktifkan PIN (cukup sesi login) atau ganti PIN (butuh currentPin)
     *     security: [{ bearerAuth: [] }]
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [pin], properties: { pin: { type: string, pattern: "^\\d{6}$" }, currentPin: { type: string, pattern: "^\\d{6}$", description: "Wajib bila PIN sudah aktif" }, policy: { type: string, enum: [ALWAYS, NEW_DEVICE] } } }
     *     responses:
     *       200: { description: "PIN aktif / diubah, email pemberitahuan dikirim" }
     *       400: { description: PIN terlalu lemah atau currentPin kosong }
     *       401: { description: currentPin salah }
     */
    this.router.post(
      "/pin/set",
      auth,
      verifyLimiter,
      validateBody(SetPinDTO),
      this.authController.setPin,
    );

    /**
     * @openapi
     * /api/v1/auth/pin/remove:
     *   post:
     *     tags: [PIN]
     *     summary: Nonaktifkan PIN (butuh PIN saat ini)
     *     security: [{ bearerAuth: [] }]
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [pin], properties: { pin: { type: string, pattern: "^\\d{6}$" } } }
     *     responses:
     *       200: { description: PIN nonaktif }
     *       401: { description: PIN salah }
     */
    this.router.post(
      "/pin/remove",
      auth,
      verifyLimiter,
      validateBody(RemovePinDTO),
      this.authController.removePin,
    );

    /**
     * @openapi
     * /api/v1/auth/pin/policy:
     *   patch:
     *     tags: [PIN]
     *     summary: Ubah kapan PIN diminta (butuh PIN saat ini)
     *     security: [{ bearerAuth: [] }]
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema: { type: object, required: [pin, policy], properties: { pin: { type: string }, policy: { type: string, enum: [ALWAYS, NEW_DEVICE] } } }
     *     responses:
     *       200: { description: Diperbarui }
     *       401: { description: PIN salah }
     *       423: { description: PIN terkunci }
     */
    this.router.patch(
      "/pin/policy",
      auth,
      verifyLimiter,
      validateBody(UpdatePinPolicyDTO),
      this.authController.updatePinPolicy,
    );

    // ── Device tepercaya ──────────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/devices:
     *   get:
     *     tags: [Devices]
     *     summary: Device yang sudah lolos login penuh. ?deviceId= untuk menandai device ini.
     *     security: [{ bearerAuth: [] }]
     *     parameters: [{ in: query, name: deviceId, schema: { type: string } }]
     *     responses:
     *       200: { description: Daftar device }
     */
    this.router.get("/devices", auth, this.authController.getDevices);

    /**
     * @openapi
     * /api/v1/auth/devices/{id}:
     *   delete:
     *     tags: [Devices]
     *     summary: Cabut kepercayaan device. Login berikutnya dari device itu diminta PIN lagi (policy NEW_DEVICE).
     *     security: [{ bearerAuth: [] }]
     *     parameters: [{ in: path, name: id, required: true, schema: { type: integer } }]
     *     responses:
     *       200: { description: Dicabut }
     *       404: { description: Tidak ditemukan }
     */
    this.router.delete(
      "/devices/:id",
      auth,
      validateIdParam(),
      this.authController.revokeDevice,
    );

    // ── Google OAuth ──────────────────────────────────────────────────────

    /**
     * @openapi
     * /api/v1/auth/google:
     *   get:
     *     tags: [Auth]
     *     summary: Redirect ke Google. Callback set cookie token, atau cookie pinToken + ?step=pin bila PIN diminta.
     *     responses:
     *       302: { description: Redirect }
     *       503: { description: Google OAuth belum dikonfigurasi }
     */
    this.router.get("/google", this.authController.googleLogin);
    this.router.get("/google/callback", this.authController.googleCallback);
  };

  getRouter(): Router {
    return this.router;
  }
}
