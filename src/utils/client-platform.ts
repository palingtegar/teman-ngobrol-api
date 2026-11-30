import { Request } from "express";

// Mobile app (muqabla-mobile, React Native) declare diri lewat header ini
// karena httpOnly cookie tidak reliable disimpan/dikirim ulang oleh RN
// networking stack. Web (muqabla-web) tidak pernah kirim header ini, jadi
// tetap dilayani cookie-only seperti sebelumnya — tidak ada perubahan
// perilaku untuk web.
export function isMobileClient(req: Request): boolean {
  return req.headers["x-client-platform"] === "mobile";
}
