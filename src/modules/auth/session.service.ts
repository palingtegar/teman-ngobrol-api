import { User, UserStatus } from "../../generated/prisma/client";
import { intlLocale, runWithLocale, t, toLocale } from "../../i18n";
import crypto from "crypto";
import { injectable } from "tsyringe";
import { env } from "../../config";
import { ApiError } from "../../utils/api-error";
import logger from "../../utils/logger";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../prisma/prisma.service";
import { TokenService } from "./token.service";

const ACCESS_TOKEN_EXPIRES_IN = "1h";
const REFRESH_TOKEN_EXPIRES_IN_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SESSION_AGE_MS = 90 * 24 * 60 * 60 * 1000; // hard cap 90 hari per family
// Jendela toleransi race antar tab/app saat refresh. 5 menit (bukan 30 detik)
// karena mobile app yang lama di background bisa refresh dengan token lama.
const REFRESH_RACE_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_SESSIONS = 5;

export interface AuthMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

// Semua yang menyangkut sesi & refresh token. Dipakai AuthService (login,
// registrasi, Google) dan langsung oleh controller untuk refresh/logout/sessions.
// Tidak tahu apa-apa soal OTP/PIN — itu urusan AuthService & PinService.
@injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
    private readonly mailService: MailService,
  ) {}

  issueAuthTokens = async (
    user: Pick<User, "id" | "role">,
    meta: AuthMeta = {},
    familyId?: string,
    familyCreatedAt?: Date,
  ): Promise<AuthTokens> => {
    const { refreshToken, familyId: resolvedFamilyId } =
      await this.createSession(user.id, meta, familyId, familyCreatedAt);

    // familyId di JWT dipakai endpoint sesi untuk menandai "sesi saat ini"
    const accessToken = this.tokenService.generateToken(
      { id: user.id, role: user.role, familyId: resolvedFamilyId },
      env().JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRES_IN },
    );

    return { accessToken, refreshToken };
  };

  refreshToken = async (refreshToken: string, meta: AuthMeta = {}) => {
    const refreshTokenHash = this.tokenService.hashToken(refreshToken);

    const session = await this.prisma.session.findFirst({
      where: { refreshTokenHash },
    });

    if (!session) {
      throw new ApiError("auth.session.refreshInvalid", 401);
    }

    if (session.isRevoked) {
      // Hanya token yang sudah DIROTASI yang bisa dianggap "reuse" (replay).
      // Token yang dicabut karena logout / user revoke / ganti PIN / limit
      // sesi / max age bukan indikasi pencurian — cukup tolak 401.
      if (session.revokedReason !== "ROTATED") {
        throw new ApiError("auth.session.refreshInvalid", 401);
      }

      // Race antar tab: ada sesi baru di family yang sama dalam jendela
      // toleransi → 409 agar frontend retry dengan cookie terbaru
      const newerSession = await this.prisma.session.findFirst({
        where: {
          familyId: session.familyId,
          isRevoked: false,
          createdAt: { gt: new Date(Date.now() - REFRESH_RACE_TOLERANCE_MS) },
        },
      });

      if (newerSession) {
        throw new ApiError("auth.session.refreshRace", 409);
      }

      // Reuse detected — hanguskan seluruh family
      const revoked = await this.prisma.session.updateMany({
        where: { familyId: session.familyId, isRevoked: false },
        data: { isRevoked: true, revokedReason: "REUSE_DETECTED" },
      });

      // Alert hanya saat deteksi PERTAMA (ada sesi aktif yang baru dihanguskan).
      // Replay berikutnya tidak memicu email lagi — cegah spam inbox user.
      if (revoked.count > 0) {
        await this.sendSecurityAlert(session.userId, meta);
      }

      logger.warn(
        {
          familyId: session.familyId,
          userId: session.userId,
          revokedCount: revoked.count,
        },
        "Refresh token reuse detected — all family sessions revoked",
      );
      throw new ApiError("auth.session.refreshInvalid", 401);
    }

    if (session.expiresAt.getTime() < Date.now()) {
      throw new ApiError("auth.session.refreshInvalid", 401);
    }

    // Hard cap 90 hari dari login pertama di family ini
    if (session.familyCreatedAt.getTime() + MAX_SESSION_AGE_MS < Date.now()) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { isRevoked: true, revokedReason: "MAX_AGE_EXCEEDED" },
      });
      throw new ApiError("auth.session.expired", 401);
    }

    const user = await this.prisma.user.findFirst({
      where: { id: session.userId, deletedAt: null },
    });

    if (!user) {
      throw new ApiError("auth.session.refreshInvalid", 401);
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new ApiError("auth.account.notActive", 403);
    }

    // Rotasi atomik: hanya satu request yang berhasil, yang kedua dapat count 0
    const rotated = await this.prisma.session.updateMany({
      where: { id: session.id, isRevoked: false },
      data: { isRevoked: true, revokedReason: "ROTATED" },
    });

    if (rotated.count === 0) {
      throw new ApiError("auth.session.refreshRace", 409);
    }

    return this.issueAuthTokens(
      user,
      meta,
      session.familyId,
      session.familyCreatedAt,
    );
  };

  logout = async (refreshToken: string) => {
    const refreshTokenHash = this.tokenService.hashToken(refreshToken);

    const session = await this.prisma.session.findFirst({
      where: { refreshTokenHash },
    });

    if (!session || session.isRevoked) {
      throw new ApiError("auth.session.refreshInvalid", 401);
    }

    await this.prisma.session.update({
      where: { id: session.id },
      data: { isRevoked: true, revokedReason: "LOGOUT" },
    });

    return { message: t("auth.session.loggedOut") };
  };

  getSessions = async (userId: number, currentFamilyId?: string) => {
    const sessions = await this.prisma.session.findMany({
      where: { userId, isRevoked: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        familyId: true,
        familyCreatedAt: true,
        createdAt: true,
        userAgent: true,
        ipAddress: true,
      },
    });

    // Tampilkan session terbaru per family saja
    const seen = new Set<string>();
    return sessions
      .filter((s) => {
        if (seen.has(s.familyId)) return false;
        seen.add(s.familyId);
        return true;
      })
      .map((s) => ({ ...s, isCurrent: s.familyId === currentFamilyId }));
  };

  // Cabut satu session berdasarkan id (tidak bisa cabut session aktif sendiri)
  revokeSession = async (
    userId: number,
    sessionId: number,
    currentFamilyId?: string,
  ) => {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId, isRevoked: false },
    });

    if (!session) throw new ApiError("auth.session.notFound", 404);

    if (session.familyId === currentFamilyId) {
      throw new ApiError("auth.session.cannotRevokeCurrent", 400);
    }

    await this.prisma.session.updateMany({
      where: { familyId: session.familyId, userId, isRevoked: false },
      data: { isRevoked: true, revokedReason: "USER_REVOKED" },
    });

    return { message: t("auth.session.revoked") };
  };

  revokeOtherSessions = async (userId: number, currentFamilyId?: string) => {
    await this.revokeAll(userId, "USER_REVOKED", currentFamilyId);
    return { message: t("auth.session.othersRevoked") };
  };

  // Cabut semua sesi aktif user, opsional kecuali satu family (sesi saat ini)
  revokeAll = async (
    userId: number,
    reason: string,
    exceptFamilyId?: string,
  ) => {
    await this.prisma.session.updateMany({
      where: {
        userId,
        isRevoked: false,
        ...(exceptFamilyId ? { NOT: { familyId: exceptFamilyId } } : {}),
      },
      data: { isRevoked: true, revokedReason: reason },
    });
  };

  private createSession = async (
    userId: number,
    meta: AuthMeta,
    familyId?: string,
    familyCreatedAt?: Date,
  ) => {
    const refreshToken = this.tokenService.generateRefreshToken();
    const refreshTokenHash = this.tokenService.hashToken(refreshToken);
    const resolvedFamilyId = familyId ?? crypto.randomUUID();

    await this.prisma.$transaction(async (tx) => {
      const activeSessions = await tx.session.findMany({
        where: { userId, isRevoked: false, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "asc" },
        select: { familyId: true },
      });

      if (activeSessions.length >= MAX_SESSIONS) {
        const oldest = activeSessions[0];
        await tx.session.updateMany({
          where: { familyId: oldest.familyId, userId, isRevoked: false },
          data: { isRevoked: true, revokedReason: "SESSION_LIMIT_EXCEEDED" },
        });
      }

      await tx.session.create({
        data: {
          userId,
          familyId: resolvedFamilyId,
          familyCreatedAt: familyCreatedAt ?? new Date(),
          refreshTokenHash,
          userAgent: meta.userAgent,
          ipAddress: meta.ipAddress,
          expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRES_IN_MS),
        },
      });
    });

    return { refreshToken, familyId: resolvedFamilyId };
  };

  private sendSecurityAlert = async (userId: number, meta: AuthMeta) => {
    const affected = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true, locale: true },
    });
    if (!affected?.email) return;
    // Peringatan dikirim dalam bahasa akun pemilik, bukan bahasa request
    // (request yang memicunya bisa datang dari pihak lain).
    const locale = toLocale(affected.locale);

    const frontendUrl = env().FRONTEND_URL ?? "http://localhost:3004";

    try {
      await runWithLocale(locale, () =>
        this.mailService.sendEmail(
          affected.email,
          t("mail.securityAlertSubject"),
          "security-alert",
          {
            customerName: affected.fullName ?? affected.email,
            detectedAt: new Intl.DateTimeFormat(intlLocale(), {
              dateStyle: "long",
              timeStyle: "short",
              timeZone: "Asia/Jakarta",
            }).format(new Date()),
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            loginUrl: frontendUrl,
          },
          locale,
        ),
      );
    } catch (err) {
      logger.error({ err, userId }, "Failed to send security alert email");
    }
  };
}
