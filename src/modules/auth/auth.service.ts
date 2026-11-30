import { getLocale, t } from "../../i18n";
import {
  AuthProvider,
  OtpPurpose,
  User,
  UserStatus,
} from "../../generated/prisma/client";
import argon2 from "argon2";
import { injectable } from "tsyringe";
import { env } from "../../config";
import { ApiError } from "../../utils/api-error";
import { getFirstName } from "../../utils/display-name";
import logger from "../../utils/logger";
import { parseUserAgent } from "../../utils/parse-user-agent";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../prisma/prisma.service";
import { DeviceInfo, DeviceService } from "./device.service";
import { sendOtpEmail, sendSecurityNotice } from "./otp-mail";
import { OtpService } from "./otp.service";
import { PinService } from "./pin.service";
import { AuthMeta, AuthTokens, SessionService } from "./session.service";
import { TokenService } from "./token.service";

const REGISTRATION_TOKEN_EXPIRES_IN = "15m";
const PIN_CHALLENGE_TOKEN_EXPIRES_IN = "5m";
const OTP_RESEND_COOLDOWN_MS = 60_000;
// Satu penghitung gagal masuk per email + IP untuk jalur OTP dan password.
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60_000;
const LOGIN_FAILURE_REASONS = ["OTP_INVALID", "PASSWORD_INVALID"];

interface RegistrationTokenPayload {
  email: string;
  purpose: typeof OtpPurpose.REGISTER;
}

// Diterbitkan setelah OTP login lolos tapi PIN masih harus diverifikasi.
// Membawa identitas device supaya device dipercaya setelah PIN benar.
// Token reset PIN dari sesi login: terbit setelah kode OTP terverifikasi, terikat
// ke user dan sesi (familyId) yang memintanya.
interface PinResetPayload {
  id: number;
  familyId?: string;
  purpose: "PIN_RESET";
}

interface PinChallengePayload {
  id: number;
  purpose: "PIN_CHALLENGE";
  deviceId?: string;
  deviceLabel?: string;
}

// User tanpa kolom rahasia PIN
export type SafeUser = Omit<
  User,
  "pinHash" | "pinFailedAttempts" | "pinLockedUntil" | "passwordHash"
>;

export type LoginResult =
  | ({ pinRequired: false } & AuthTokens & SafeUser)
  | { pinRequired: true; pinToken: string };

// Alur auth: OTP email = kredensial utama, password = cadangan bila OTP gagal,
// PIN = lapisan kedua opsional.
//   identify → (REGISTER: register/verify-otp → register/complete {password})
//            → (LOGIN:    login/verify-otp | login/password → [login/pin/verify])
// Google OAuth tetap ada dan tunduk pada PIN yang sama.
@injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
    private readonly otpService: OtpService,
    private readonly mailService: MailService,
    private readonly sessionService: SessionService,
    private readonly pinService: PinService,
    private readonly deviceService: DeviceService,
  ) {}

  // ── 1. Identify: selalu kirim OTP, mode memberi tahu langkah berikutnya ──

  identify = async (email: string) => {
    // Tanpa filter deletedAt: akun suspended tidak boleh lolos dengan "daftar
    // ulang", akun soft-deleted boleh daftar ulang (diaktifkan kembali).
    const existing = await this.prisma.user.findUnique({ where: { email } });

    if (existing && existing.deletedAt === null) {
      this.assertActive(existing);
      const code = await this.otpService.generateOtpForEmail(
        email,
        OtpPurpose.LOGIN,
      );
      await sendOtpEmail(this.mailService, email, OtpPurpose.LOGIN, code);
      return { mode: "LOGIN" as const };
    }

    if (existing?.status === UserStatus.SUSPENDED) {
      throw new ApiError("auth.account.suspended", 403);
    }

    const code = await this.otpService.generateOtpForEmail(
      email,
      OtpPurpose.REGISTER,
    );
    await sendOtpEmail(this.mailService, email, OtpPurpose.REGISTER, code);
    return { mode: "REGISTER" as const };
  };

  // Apakah email ini boleh memakai login password? Hanya true bila akun ada,
  // aktif, tidak dihapus, dan punya password. Tidak membedakan "belum
  // terdaftar" dari "terdaftar tanpa password" (akun Google/lama), dan tidak
  // mengirim email. Dipanggil web saat email diketik untuk menampilkan opsi
  // password; dibatasi ketat di router karena tetap memberi petunjuk status akun.
  passwordOption = async (email: string) => {
    const user = await this.prisma.user.findFirst({
      where: {
        email,
        deletedAt: null,
        status: UserStatus.ACTIVE,
        passwordHash: { not: null },
      },
      select: { id: true },
    });
    return { available: !!user };
  };

  resendOtp = async (
    email: string,
    purpose: typeof OtpPurpose.REGISTER | typeof OtpPurpose.LOGIN,
  ) => {
    const recentOtp = await this.prisma.otp.findFirst({
      where: {
        email,
        purpose,
        createdAt: { gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
      },
      orderBy: { createdAt: "desc" },
    });

    if (recentOtp) {
      const wait = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS -
          (Date.now() - recentOtp.createdAt.getTime())) /
          1000,
      );
      throw new ApiError("auth.otp.cooldown", 429, { seconds: wait });
    }

    // LOGIN hanya untuk akun aktif; respons tetap generik supaya tidak
    // membocorkan status akun lewat endpoint ini.
    if (purpose === OtpPurpose.LOGIN) {
      const user = await this.prisma.user.findFirst({
        where: { email, deletedAt: null, status: UserStatus.ACTIVE },
        select: { id: true },
      });
      if (!user) return { message: t("auth.otp.sent") };
    }

    const code = await this.otpService.generateOtpForEmail(email, purpose);
    await sendOtpEmail(this.mailService, email, purpose, code);
    return { message: t("auth.otp.sent") };
  };

  // ── 2. Registrasi (tanpa password) ─────────────────────────────────────

  verifyRegisterOtp = async (email: string, code: string) => {
    await this.otpService.verifyOtpForEmail(email, OtpPurpose.REGISTER, code);

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing?.status === UserStatus.SUSPENDED) {
      throw new ApiError("auth.account.suspended", 403);
    }

    const registrationToken = this.tokenService.generateToken(
      { email, purpose: OtpPurpose.REGISTER },
      env().JWT_SECRET,
      { expiresIn: REGISTRATION_TOKEN_EXPIRES_IN },
    );

    return { registrationToken, fullName: existing?.fullName ?? null };
  };

  completeRegistration = async (
    params: {
      registrationToken: string;
      fullName: string;
      password: string;
      passwordConfirmation: string;
      phone?: string;
    } & DeviceInfo,
    meta: AuthMeta = {},
  ) => {
    let payload: RegistrationTokenPayload;
    try {
      payload = this.tokenService.verifyToken<RegistrationTokenPayload>(
        params.registrationToken,
        env().JWT_SECRET,
      );
    } catch {
      throw new ApiError("auth.register.tokenInvalidOrExpired", 401);
    }
    if (payload.purpose !== OtpPurpose.REGISTER) {
      throw new ApiError("auth.register.tokenInvalid", 401);
    }

    if (params.password !== params.passwordConfirmation) {
      throw new ApiError("auth.password.mismatch", 400);
    }

    const { email } = payload;
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing?.status === UserStatus.SUSPENDED) {
      throw new ApiError("auth.account.suspended", 403);
    }
    const passwordHash = await argon2.hash(params.password);

    // Email soft-deleted boleh daftar ulang: record lama diaktifkan kembali.
    // PIN lama ikut dibersihkan supaya akun mulai bersih.
    const wasDeleted = existing?.deletedAt != null;
    const user = await this.prisma.user.upsert({
      where: { email },
      create: {
        email,
        fullName: params.fullName,
        displayName: getFirstName(params.fullName),
        passwordHash,
        ...(params.phone ? { phone: params.phone } : {}),
        // Bahasa awal = bahasa yang dipakai saat mendaftar.
        locale: getLocale(),
      },
      update: {
        fullName: params.fullName,
        displayName: getFirstName(params.fullName),
        passwordHash,
        // Tanpa nomor di permintaan: nomor lama (bila ada) dibiarkan.
        ...(params.phone ? { phone: params.phone } : {}),
        ...(wasDeleted
          ? {
              deletedAt: null,
              status: UserStatus.ACTIVE,
              pinHash: null,
              pinFailedAttempts: 0,
              pinLockedUntil: null,
            }
          : {}),
      },
    });

    await this.prisma.userAuthProvider.upsert({
      where: {
        provider_providerUid: {
          provider: AuthProvider.LOCAL,
          providerUid: email,
        },
      },
      create: {
        userId: user.id,
        provider: AuthProvider.LOCAL,
        providerUid: email,
      },
      update: {},
    });

    if (wasDeleted) await this.deviceService.revokeAll(user.id);

    return this.completeLogin(user, params, meta);
  };

  // ── 3. Login: OTP → [PIN] ───────────────────────────────────────────────

  verifyLoginOtp = async (
    params: { email: string; code: string } & DeviceInfo,
    meta: AuthMeta = {},
  ): Promise<LoginResult> => {
    const { email, code } = params;

    await this.assertNotLockedOut(email, meta);

    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    if (!user) {
      await this.logAttempt(email, null, "USER_NOT_FOUND", meta);
      throw new ApiError("auth.otp.invalidOrExpired", 400);
    }

    if (user.status !== UserStatus.ACTIVE) {
      await this.logAttempt(email, user.id, "ACCOUNT_INACTIVE", meta);
      this.assertActive(user);
    }

    try {
      await this.otpService.verifyOtpForEmail(email, OtpPurpose.LOGIN, code);
    } catch (err) {
      await this.logAttempt(email, user.id, "OTP_INVALID", meta);
      throw err;
    }

    return this.finishCredentialLogin(user, params, meta);
  };

  // Login cadangan: password, dipakai saat OTP tidak sampai. Berbagi penghitung
  // gagal masuk dengan jalur OTP, jadi dua jalur tidak memberi dua jatah tebakan.
  // Semua kegagalan (email tak dikenal, akun tanpa password, password salah)
  // memberi pesan yang sama supaya status akun tidak bocor.
  loginWithPassword = async (
    params: { email: string; password: string } & DeviceInfo,
    meta: AuthMeta = {},
  ): Promise<LoginResult> => {
    const { email, password } = params;

    await this.assertNotLockedOut(email, meta);

    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    const valid =
      !!user?.passwordHash &&
      (await argon2.verify(user.passwordHash, password));
    if (!user || !valid) {
      await this.logAttempt(
        email,
        user?.id ?? null,
        user ? "PASSWORD_INVALID" : "USER_NOT_FOUND",
        meta,
      );
      throw new ApiError("auth.password.invalidCredentials", 401);
    }

    if (user.status !== UserStatus.ACTIVE) {
      await this.logAttempt(email, user.id, "ACCOUNT_INACTIVE", meta);
      this.assertActive(user);
    }

    return this.finishCredentialLogin(user, params, meta);
  };

  // Setelah kredensial utama benar (OTP atau password): PIN bila diminta,
  // kalau tidak langsung terbitkan sesi.
  private finishCredentialLogin = async (
    user: User,
    params: DeviceInfo,
    meta: AuthMeta,
  ): Promise<LoginResult> => {
    const deviceTrusted = await this.deviceService.isTrusted(
      user.id,
      params.deviceId,
    );

    if (this.pinService.isRequired(user, deviceTrusted)) {
      const pinToken = this.tokenService.generateToken(
        {
          id: user.id,
          purpose: "PIN_CHALLENGE",
          deviceId: params.deviceId,
          deviceLabel: params.deviceLabel,
        } satisfies PinChallengePayload,
        env().JWT_SECRET,
        { expiresIn: PIN_CHALLENGE_TOKEN_EXPIRES_IN },
      );
      return { pinRequired: true, pinToken };
    }

    const result = await this.completeLogin(user, params, meta);
    return { pinRequired: false, ...result };
  };

  // Kunci sementara per email + IP: LOGIN_MAX_FAILURES gagal (OTP atau
  // password) dalam LOGIN_LOCKOUT_MS sejak login sukses terakhir.
  private assertNotLockedOut = async (email: string, meta: AuthMeta) => {
    const since = new Date(Date.now() - LOGIN_LOCKOUT_MS);
    const lastSuccess = await this.prisma.loginAttempt.findFirst({
      where: { email, ipAddress: meta.ipAddress ?? null, status: "SUCCESS" },
      orderBy: { attemptedAt: "desc" },
      select: { attemptedAt: true },
    });
    const failures = await this.prisma.loginAttempt.findMany({
      where: {
        email,
        ipAddress: meta.ipAddress ?? null,
        status: "FAILED",
        failureReason: { in: LOGIN_FAILURE_REASONS },
        attemptedAt: {
          gt:
            lastSuccess && lastSuccess.attemptedAt > since
              ? lastSuccess.attemptedAt
              : since,
        },
      },
      orderBy: { attemptedAt: "asc" },
      select: { attemptedAt: true },
    });
    if (failures.length >= LOGIN_MAX_FAILURES) {
      const unlockAt =
        failures[failures.length - LOGIN_MAX_FAILURES].attemptedAt.getTime() +
        LOGIN_LOCKOUT_MS;
      throw new ApiError("auth.login.lockedOut", 429, {
        minutes: Math.max(1, Math.ceil((unlockAt - Date.now()) / 60_000)),
      });
    }
  };

  verifyLoginPin = async (
    pinToken: string,
    pin: string,
    meta: AuthMeta = {},
  ) => {
    const { user, device } = await this.resolvePinChallenge(pinToken);

    try {
      await this.pinService.verify(user, pin);
    } catch (err) {
      await this.logAttempt(
        user.email,
        user.id,
        (err as ApiError).status === 423 ? "PIN_LOCKED" : "PIN_INVALID",
        meta,
      );
      throw err;
    }

    return this.completeLogin(user, device, meta);
  };

  // Lupa PIN di tengah login: bukti email (OTP RESET_PIN) menggantikan PIN lama
  forgotPin = async (pinToken: string) => {
    const { user } = await this.resolvePinChallenge(pinToken);
    return this.sendResetPinOtp(user.id, user.email);
  };

  // Lupa PIN dari sesi yang sudah login (halaman keamanan): OTP RESET_PIN yang
  // sama dengan alur login, hanya penggunanya sudah terautentikasi.
  forgotPinForUser = async (userId: number) => {
    const user = await this.findUserWithPin(userId);
    return this.sendResetPinOtp(user.id, user.email);
  };

  private sendResetPinOtp = async (userId: number, email: string) => {
    const recent = await this.prisma.otp.findFirst({
      where: {
        userId,
        purpose: OtpPurpose.RESET_PIN,
        createdAt: { gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
      },
    });
    if (recent) {
      throw new ApiError("auth.otp.cooldown", 429, { seconds: 60 });
    }

    const code = await this.otpService.generateOtp(
      userId,
      OtpPurpose.RESET_PIN,
    );
    await sendOtpEmail(this.mailService, email, OtpPurpose.RESET_PIN, code);
    return { message: t("auth.pin.resetSent") };
  };

  // Reset PIN saat login, dua langkah: (1) verifikasi kode OTP RESET_PIN, dapat
  // token reset; (2) PIN baru dengan token itu, lalu login.
  verifyResetPinCode = async (pinToken: string, code: string) => {
    const { user } = await this.resolvePinChallenge(pinToken);
    await this.otpService.verifyOtp(user.id, OtpPurpose.RESET_PIN, code);
    return { resetToken: this.signResetToken(user.id) };
  };

  resetPin = async (
    pinToken: string,
    resetToken: string,
    newPin: string,
    meta: AuthMeta = {},
  ) => {
    const { user, device } = await this.resolvePinChallenge(pinToken);
    this.assertResetToken(resetToken, user.id);

    await this.pinService.resetPin(user.id, newPin);

    // Reset PIN = kejadian keamanan: semua sesi & device lain dikeluarkan
    await this.sessionService.revokeAll(user.id, "PIN_RESET");
    await this.deviceService.revokeAll(user.id);

    return this.completeLogin(user, device, meta);
  };

  // Reset PIN dari sesi login, dua langkah: (1) verifikasi kode OTP RESET_PIN
  // dari email, dapat token reset berumur pendek; (2) PIN baru + token itu.
  // Sesi saat ini dipertahankan; semua sesi lain dikeluarkan.
  verifyResetPinCodeForUser = async (
    userId: number,
    familyId: string | undefined,
    code: string,
  ) => {
    const user = await this.findUserWithPin(userId);
    await this.otpService.verifyOtp(user.id, OtpPurpose.RESET_PIN, code);
    return { resetToken: this.signResetToken(user.id, familyId) };
  };

  resetPinForUser = async (
    userId: number,
    familyId: string | undefined,
    resetToken: string,
    newPin: string,
  ) => {
    this.assertResetToken(resetToken, userId, familyId);

    const user = await this.findUserWithPin(userId);
    await this.pinService.resetPin(user.id, newPin);
    await this.sessionService.revokeAll(user.id, "PIN_RESET", familyId);
    return { message: t("auth.pin.resetDone") };
  };

  private signResetToken = (userId: number, familyId?: string) =>
    this.tokenService.generateToken(
      { id: userId, familyId, purpose: "PIN_RESET" } satisfies PinResetPayload,
      env().JWT_SECRET,
      { expiresIn: PIN_CHALLENGE_TOKEN_EXPIRES_IN },
    );

  // Token reset terikat ke user dan (bila ada) sesi yang memintanya. Token dari
  // alur login (tanpa familyId) tidak berlaku di sesi, dan sebaliknya.
  private assertResetToken = (
    resetToken: string,
    userId: number,
    familyId?: string,
  ) => {
    let payload: PinResetPayload;
    try {
      payload = this.tokenService.verifyToken<PinResetPayload>(
        resetToken,
        env().JWT_SECRET,
      );
    } catch {
      throw new ApiError("auth.pin.tokenInvalidOrExpired", 401);
    }
    if (
      payload.purpose !== "PIN_RESET" ||
      payload.id !== userId ||
      payload.familyId !== familyId
    ) {
      throw new ApiError("auth.pin.tokenInvalid", 401);
    }
  };

  private findUserWithPin = async (userId: number) => {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) throw new ApiError("user.notFound", 404);
    this.assertActive(user);
    if (!user.pinHash) throw new ApiError("auth.pin.notEnabled", 400);
    return user;
  };

  // ── 4. Google OAuth: lewati OTP, tetap kena PIN ─────────────────────────

  loginWithProvider = async (
    user: User,
    meta: AuthMeta = {},
  ): Promise<LoginResult> => {
    this.assertActive(user);

    // Redirect browser tidak membawa deviceId → dianggap device belum dipercaya
    if (this.pinService.isRequired(user, false)) {
      const pinToken = this.tokenService.generateToken(
        { id: user.id, purpose: "PIN_CHALLENGE" } satisfies PinChallengePayload,
        env().JWT_SECRET,
        { expiresIn: PIN_CHALLENGE_TOKEN_EXPIRES_IN },
      );
      return { pinRequired: true, pinToken };
    }

    const result = await this.completeLogin(user, {}, meta);
    return { pinRequired: false, ...result };
  };

  // ── internal ────────────────────────────────────────────────────────────

  // Titik akhir semua jalur login yang berhasil: catat, percayai device,
  // kabari kalau device baru, terbitkan token.
  private completeLogin = async (
    user: User,
    device: DeviceInfo,
    meta: AuthMeta,
  ) => {
    const [wasTrusted, hadAnyDevice] = await Promise.all([
      this.deviceService.isTrusted(user.id, device.deviceId),
      this.deviceService.hasAny(user.id),
    ]);

    await this.deviceService.trust(user.id, device, meta);
    await this.logAttempt(user.email, user.id, null, meta);

    // Email perangkat baru hanya kalau user sudah punya device tepercaya
    // sebelumnya — login pertama kali tidak perlu diberi tahu.
    if (!wasTrusted && hadAnyDevice) {
      void sendSecurityNotice(this.mailService, user, "newDevice", {
        name: getFirstName(user.fullName) ?? user.email,
        device: `${parseUserAgent(meta.userAgent, meta.ipAddress)}${device.deviceLabel ? ` (${device.deviceLabel})` : ""}`,
      }).catch((err) => logger.warn({ err }, "New device notice failed"));
    }

    const tokens = await this.sessionService.issueAuthTokens(user, meta);
    const {
      pinHash: _pin,
      pinFailedAttempts: _fa,
      pinLockedUntil: _lu,
      passwordHash: _ph,
      ...safeUser
    } = user;
    return { ...safeUser, ...tokens };
  };

  private resolvePinChallenge = async (pinToken: string) => {
    let payload: PinChallengePayload;
    try {
      payload = this.tokenService.verifyToken<PinChallengePayload>(
        pinToken,
        env().JWT_SECRET,
      );
    } catch {
      throw new ApiError("auth.pin.tokenInvalidOrExpired", 401);
    }
    if (payload.purpose !== "PIN_CHALLENGE") {
      throw new ApiError("auth.pin.tokenInvalid", 401);
    }

    const user = await this.prisma.user.findFirst({
      where: { id: payload.id, deletedAt: null },
    });
    if (!user) throw new ApiError("auth.pin.tokenInvalid", 401);
    this.assertActive(user);

    const device: DeviceInfo = {
      deviceId: payload.deviceId,
      deviceLabel: payload.deviceLabel,
    };
    return { user, device };
  };

  private assertActive = (user: Pick<User, "status">) => {
    if (user.status === UserStatus.SUSPENDED) {
      throw new ApiError("auth.account.suspended", 403);
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new ApiError("auth.account.inactive", 403);
    }
  };

  private logAttempt = async (
    email: string,
    userId: number | null,
    failureReason: string | null,
    meta: AuthMeta,
  ) => {
    await this.prisma.loginAttempt.create({
      data: {
        email,
        userId,
        status: failureReason ? "FAILED" : "SUCCESS",
        failureReason,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
  };
}
