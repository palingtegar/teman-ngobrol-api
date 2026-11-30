import { OtpPurpose, PinPolicy, User } from "../../generated/prisma/client";
import { t } from "../../i18n";
import argon2 from "argon2";
import { injectable } from "tsyringe";
import { ApiError } from "../../utils/api-error";
import logger from "../../utils/logger";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../prisma/prisma.service";
import { sendOtpEmail, sendSecurityNotice } from "./otp-mail";
import { OtpService } from "./otp.service";

const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60_000;

// PIN 6 digit yang terlalu mudah ditebak. Ditolak saat set.
const WEAK_PINS = new Set([
  "000000",
  "111111",
  "222222",
  "333333",
  "444444",
  "555555",
  "666666",
  "777777",
  "888888",
  "999999",
  "123456",
  "654321",
  "012345",
  "543210",
  "123123",
  "112233",
  "121212",
]);

type PinUser = Pick<
  User,
  | "id"
  | "email"
  | "pinHash"
  | "pinPolicy"
  | "pinFailedAttempts"
  | "pinLockedUntil"
>;

// PIN = lapisan kedua opsional SETELAH OTP email, bukan pengganti password.
// Karena OTP sudah menyaring, PIN 6 digit + lockout per user cukup sebagai
// faktor kedua. Di dalam sesi login, mengganti/menghapus PIN butuh PIN saat
// ini; hanya alur lupa PIN (di tengah login) yang memakai OTP. Semua perubahan
// diberi tahu lewat email.
@injectable()
export class PinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpService: OtpService,
    private readonly mailService: MailService,
  ) {}

  // Apakah PIN harus diminta setelah OTP untuk user & device ini
  isRequired = (user: PinUser, deviceTrusted: boolean): boolean => {
    if (!user.pinHash) return false;
    if (user.pinPolicy === PinPolicy.NEW_DEVICE) return !deviceTrusted;
    return true;
  };

  // Verifikasi PIN dengan lockout per user: 5x salah → kunci 15 menit.
  // 423 saat terkunci, 401 saat salah. Pemanggil yang mencatat LoginAttempt.
  verify = async (user: PinUser, pin: string): Promise<void> => {
    if (!user.pinHash) {
      throw new ApiError("auth.pin.notEnabled", 400);
    }

    if (user.pinLockedUntil && user.pinLockedUntil.getTime() > Date.now()) {
      const remainingMinutes = Math.ceil(
        (user.pinLockedUntil.getTime() - Date.now()) / 60_000,
      );
      throw new ApiError("auth.pin.locked", 423, { minutes: remainingMinutes });
    }

    const valid = await argon2.verify(user.pinHash, pin);

    if (!valid) {
      const attempts = user.pinFailedAttempts + 1;
      const locked = attempts >= PIN_MAX_ATTEMPTS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: locked
          ? {
              pinFailedAttempts: 0,
              pinLockedUntil: new Date(Date.now() + PIN_LOCKOUT_MS),
            }
          : { pinFailedAttempts: attempts },
      });
      if (locked) {
        throw new ApiError("auth.pin.locked", 423, { minutes: 15 });
      }
      throw new ApiError("auth.pin.wrong", 401, {
        remaining: PIN_MAX_ATTEMPTS - attempts,
      });
    }

    if (user.pinFailedAttempts > 0 || user.pinLockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { pinFailedAttempts: 0, pinLockedUntil: null },
      });
    }
  };

  getStatus = async (userId: number) => {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { pinHash: true, pinPolicy: true, pinLockedUntil: true },
    });
    return {
      enabled: !!user.pinHash,
      policy: user.pinPolicy,
      lockedUntil:
        user.pinLockedUntil && user.pinLockedUntil.getTime() > Date.now()
          ? user.pinLockedUntil
          : null,
    };
  };

  // ── Set / ganti PIN (sesi login = bukti identitas) ──────────────────────
  // Aktifkan PIN pertama kali cukup dengan sesi login. Mengganti PIN yang
  // sudah aktif butuh PIN saat ini, supaya sesi yang dibajak tidak bisa
  // menimpanya. Lupa PIN hanya lewat alur login (OTP RESET_PIN).

  setPin = async (
    userId: number,
    pin: string,
    currentPin?: string,
    policy?: PinPolicy,
  ) => {
    const user = await this.findActive(userId);
    this.assertStrongPin(pin);

    const wasEnabled = !!user.pinHash;
    if (wasEnabled) {
      if (!currentPin) throw new ApiError("auth.pin.currentRequired", 400);
      await this.verify(user, currentPin);
    }
    await this.storePin(userId, pin, policy ?? user.pinPolicy);

    void sendSecurityNotice(
      this.mailService,
      user,
      wasEnabled ? "pinChanged" : "pinEnabled",
    );

    return {
      message: wasEnabled ? t("auth.pin.changed") : t("auth.pin.enabled"),
    };
  };

  // Dipakai alur "lupa PIN" saat login (OTP RESET_PIN sudah diverifikasi pemanggil)
  resetPin = async (userId: number, pin: string) => {
    const user = await this.findActive(userId);
    this.assertStrongPin(pin);
    await this.storePin(userId, pin, user.pinPolicy);
    void sendSecurityNotice(this.mailService, user, "pinReset");
  };

  // ── Hapus PIN (butuh PIN saat ini) ──────────────────────────────────────

  removePin = async (userId: number, pin: string) => {
    const user = await this.findActive(userId);
    if (!user.pinHash) throw new ApiError("auth.pin.notEnabled", 400);
    await this.verify(user, pin);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        pinHash: null,
        pinFailedAttempts: 0,
        pinLockedUntil: null,
        pinPolicy: PinPolicy.ALWAYS,
      },
    });

    void sendSecurityNotice(this.mailService, user, "pinRemoved");

    return { message: t("auth.pin.removed") };
  };

  // ── Kebijakan (butuh PIN saat ini) ──────────────────────────────────────

  updatePolicy = async (userId: number, pin: string, policy: PinPolicy) => {
    const user = await this.findActive(userId);
    if (!user.pinHash) throw new ApiError("auth.pin.notEnabled", 400);
    await this.verify(user, pin);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinPolicy: policy },
    });
    return { message: t("auth.pin.policyUpdated"), policy };
  };

  // ── internal ────────────────────────────────────────────────────────────

  private findActive = async (userId: number) => {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) throw new ApiError("user.notFound", 404);
    return user;
  };

  private storePin = async (userId: number, pin: string, policy: PinPolicy) => {
    const pinHash = await argon2.hash(pin);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        pinHash,
        pinPolicy: policy,
        pinFailedAttempts: 0,
        pinLockedUntil: null,
      },
    });
  };

  private assertStrongPin = (pin: string) => {
    if (WEAK_PINS.has(pin)) {
      throw new ApiError("auth.pin.weak", 400);
    }
  };

  private assertOtpCooldown = async (userId: number, purpose: OtpPurpose) => {
    const recent = await this.prisma.otp.findFirst({
      where: {
        userId,
        purpose,
        createdAt: { gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
      },
      orderBy: { createdAt: "desc" },
    });
    if (recent) {
      const wait = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (Date.now() - recent.createdAt.getTime())) /
          1000,
      );
      logger.debug({ userId, purpose }, "OTP cooldown active");
      throw new ApiError("auth.otp.cooldown", 429, { seconds: wait });
    }
  };
}
