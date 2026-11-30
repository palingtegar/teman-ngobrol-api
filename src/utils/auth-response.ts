import { Request, Response } from "express";
import { isMobileClient } from "./client-platform";

const ACCESS_TOKEN_COOKIE_MAX_AGE = 60 * 60 * 1000; // 1 jam
const REFRESH_TOKEN_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30 hari

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

// Dipakai bareng oleh AuthController (v1) & AuthV2Controller (v2) — v1 dan
// v2 butuh persis logic yang sama (cookie utk web, body token utk mobile),
// jadi di-share di sini alih-alih diduplikasi lagi seperti setAuthCookies
// sebelumnya. `refreshCookiePath` beda per versi ("/v1/auth" vs "/v2/auth")
// supaya refreshToken cookie tetap ter-scope ke endpoint yang benar.
export function setAuthCookies(
  res: Response,
  tokens: AuthTokens,
  refreshCookiePath: string,
): void {
  const isProd = process.env.NODE_ENV === "production";

  res.cookie("accessToken", tokens.accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "strict" : "lax",
    maxAge: ACCESS_TOKEN_COOKIE_MAX_AGE,
  });

  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "strict" : "lax",
    maxAge: REFRESH_TOKEN_COOKIE_MAX_AGE,
    path: refreshCookiePath,
  });
}

export function sendAuthResult<T extends Record<string, unknown>>(
  req: Request,
  res: Response,
  status: number,
  tokens: AuthTokens,
  rest: T,
  refreshCookiePath: string,
): void {
  if (isMobileClient(req)) {
    res.status(status).send({ ...rest, ...tokens });
    return;
  }

  setAuthCookies(res, tokens, refreshCookiePath);
  res.status(status).send(rest);
}

export function clearAuthCookies(
  req: Request,
  res: Response,
  refreshCookiePath: string,
): void {
  if (isMobileClient(req)) return;
  res.clearCookie("accessToken");
  res.clearCookie("refreshToken", { path: refreshCookiePath });
}
