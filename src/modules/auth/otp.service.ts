import { OtpPurpose } from "../../generated/prisma/client";
import crypto from "crypto";
import { injectable } from "tsyringe";
import { ApiError } from "../../utils/api-error";
import { PrismaService } from "../prisma/prisma.service";

const OTP_LENGTH = 6;
const OTP_EXPIRES_IN_MS = 5 * 60 * 1000;

@injectable()
export class OtpService {
  constructor(private readonly prisma: PrismaService) {}

  generateOtp = async (
    userId: number,
    purpose: OtpPurpose,
  ): Promise<string> => {
    const code = crypto
      .randomInt(0, 10 ** OTP_LENGTH)
      .toString()
      .padStart(OTP_LENGTH, "0");

    await this.prisma.otp.updateMany({
      where: { userId, purpose, verifiedAt: null, invalidatedAt: null },
      data: { invalidatedAt: new Date() },
    });

    await this.prisma.otp.create({
      data: {
        userId,
        purpose,
        codeHash: this.hashCode(code),
        expiresAt: new Date(Date.now() + OTP_EXPIRES_IN_MS),
      },
    });

    return code;
  };

  verifyOtp = async (
    userId: number,
    purpose: OtpPurpose,
    code: string,
  ): Promise<void> => {
    const otp = await this.prisma.otp.findFirst({
      where: { userId, purpose, verifiedAt: null, invalidatedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!otp || otp.expiresAt.getTime() < Date.now()) {
      throw new ApiError("auth.otp.invalidOrExpired", 400);
    }

    if (otp.attempts >= otp.maxAttempts) {
      throw new ApiError("auth.otp.tooManyAttempts", 400);
    }

    if (!this.timingSafeEqual(this.hashCode(code), otp.codeHash)) {
      await this.prisma.otp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new ApiError("auth.otp.wrong", 400);
    }

    await this.prisma.otp.update({
      where: { id: otp.id },
      data: { verifiedAt: new Date() },
    });
  };

  generateOtpForEmail = async (
    email: string,
    purpose: OtpPurpose,
  ): Promise<string> => {
    const code = crypto
      .randomInt(0, 10 ** OTP_LENGTH)
      .toString()
      .padStart(OTP_LENGTH, "0");

    await this.prisma.otp.updateMany({
      where: { email, purpose, verifiedAt: null, invalidatedAt: null },
      data: { invalidatedAt: new Date() },
    });

    await this.prisma.otp.create({
      data: {
        email,
        purpose,
        codeHash: this.hashCode(code),
        expiresAt: new Date(Date.now() + OTP_EXPIRES_IN_MS),
      },
    });

    return code;
  };

  verifyOtpForEmail = async (
    email: string,
    purpose: OtpPurpose,
    code: string,
  ): Promise<void> => {
    const otp = await this.prisma.otp.findFirst({
      where: { email, purpose, verifiedAt: null, invalidatedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!otp || otp.expiresAt.getTime() < Date.now()) {
      throw new ApiError("auth.otp.invalidOrExpired", 400);
    }

    if (otp.attempts >= otp.maxAttempts) {
      throw new ApiError("auth.otp.tooManyAttempts", 400);
    }

    if (!this.timingSafeEqual(this.hashCode(code), otp.codeHash)) {
      await this.prisma.otp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new ApiError("auth.otp.wrong", 400);
    }

    await this.prisma.otp.update({
      where: { id: otp.id },
      data: { verifiedAt: new Date() },
    });
  };

  private hashCode = (code: string): string =>
    crypto.createHash("sha256").update(code).digest("hex");

  private timingSafeEqual = (a: string, b: string): boolean => {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  };
}
