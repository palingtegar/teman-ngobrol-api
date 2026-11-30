import { Router } from "express";
import v1Router from "../v1";

/**
 * V2 Strategy
 * -----------
 * V2 mewarisi semua route dari v1 secara default.
 * Hanya tambahkan route di sini jika ada perubahan breaking dari v1:
 *
 *   import { NewAuthRouter } from "../../modules/auth-v2/auth.router";
 *   v2Router.use("/auth", container.resolve(NewAuthRouter).getRouter());
 *
 * Route yang tidak di-override akan tetap dilayani oleh v1 handler
 * melalui fallback di bawah. Urutan penting — override harus didaftarkan
 * SEBELUM fallback v1.
 *
 * Contoh:
 *   v2Router.use("/auth",  newAuthRouter);   // override
 *   v2Router.use(v1Router);                  // fallback sisanya dari v1
 *
 * Untuk sekarang v2 belum ada perubahan — semua request diteruskan ke v1.
 */

const v2Router = Router();

// Fallback: teruskan semua ke v1 sampai ada breaking change
v2Router.use(v1Router);

export default v2Router;
