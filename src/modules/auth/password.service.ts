import argon2 from "argon2";
import { injectable } from "tsyringe";
import { t } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../prisma/prisma.service";
import { sendSecurityNotice } from "./otp-mail";

// Password = kredensial cadangan bila OTP tidak sampai (lihat AuthService).
// Akun yang belum punya password (Google/lama) boleh membuatnya dari sesi login;
// yang sudah punya wajib menyertakan password saat ini, supaya sesi yang
// dibajak tidak bisa menimpanya. Semua perubahan diberi tahu lewat email.
@injectable()
export class PasswordService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  getStatus = async (userId: number) => {
    const user = await this.prisma.user.findFirstOrThrow({
      where: { id: userId, deletedAt: null },
      select: { passwordHash: true },
    });
    return { enabled: !!user.passwordHash };
  };

  setPassword = async (
    userId: number,
    params: {
      password: string;
      passwordConfirmation: string;
      currentPassword?: string;
    },
  ) => {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) throw new ApiError("user.notFound", 404);

    if (params.password !== params.passwordConfirmation) {
      throw new ApiError("auth.password.mismatch", 400);
    }

    const wasEnabled = !!user.passwordHash;
    if (user.passwordHash) {
      if (!params.currentPassword) {
        throw new ApiError("auth.password.currentRequired", 400);
      }
      if (!(await argon2.verify(user.passwordHash, params.currentPassword))) {
        throw new ApiError("auth.password.currentWrong", 401);
      }
      if (params.password === params.currentPassword) {
        throw new ApiError("auth.password.sameAsCurrent", 400);
      }
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash(params.password) },
    });

    void sendSecurityNotice(
      this.mailService,
      user,
      wasEnabled ? "passwordChanged" : "passwordSet",
    );

    return {
      message: wasEnabled ? t("auth.password.changed") : t("auth.password.set"),
    };
  };
}
