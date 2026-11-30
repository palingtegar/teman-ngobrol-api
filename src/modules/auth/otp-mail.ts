import { OtpPurpose } from "../../generated/prisma/client";
import { MessageParams, runWithLocale, t, toLocale } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { MailService } from "../mail/mail.service";

// Subjek per purpose ada di katalog i18n: mail.otpSubject.<PURPOSE>.
// Kode dipasang DI DEPAN subjek dan preheader supaya terbaca langsung di
// notifikasi/daftar inbox tanpa membuka email.
const otpSubject = (purpose: OtpPurpose, code: string) =>
  t(`mail.otpSubject.${purpose}` as `mail.otpSubject.${OtpPurpose}`, { code });

// Kirim kode OTP lewat template "otp" (bahasa mengikuti locale request).
// Gagal kirim = request gagal 500, karena user tidak akan pernah menerima kodenya.
export const sendOtpEmail = async (
  mailService: MailService,
  email: string,
  purpose: OtpPurpose,
  code: string,
): Promise<void> => {
  const subject = otpSubject(purpose, code);
  const preheader = t("mail.otpPreheader");
  try {
    await mailService.sendEmail(email, subject, "otp", {
      subject,
      preheader,
      code,
    });
  } catch {
    throw new ApiError("auth.otp.sendFailed", 500);
  }
};

export type SecurityNotice =
  | "pinEnabled"
  | "pinChanged"
  | "pinReset"
  | "pinRemoved"
  | "passwordSet"
  | "passwordChanged"
  | "newDevice";

// Notifikasi keamanan singkat. Judul dan isi diambil dari katalog
// mail.notice.<notice>.{title,body}, dalam bahasa yang tersimpan di akun
// penerima (users.locale), bukan bahasa request: notifikasi bisa dipicu dari
// perangkat lain. Best-effort: kegagalan tidak boleh menggagalkan flow pemanggil.
export const sendSecurityNotice = async (
  mailService: MailService,
  recipient: { email: string; locale: string },
  notice: SecurityNotice,
  params?: MessageParams,
): Promise<void> => {
  const locale = toLocale(recipient.locale);
  await runWithLocale(locale, async () => {
    const title = t(`mail.notice.${notice}.title`);
    const body = t(`mail.notice.${notice}.body`, params);
    try {
      await mailService.sendEmail(
        recipient.email,
        `${title} — ${t("mail.brand")}`,
        "notification",
        { title, body },
        locale,
      );
    } catch {
      // di-log oleh pemanggil bila perlu
    }
  });
};
