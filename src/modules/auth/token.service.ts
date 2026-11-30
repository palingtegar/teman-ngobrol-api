import crypto from "crypto";
import jwt, { SignOptions } from "jsonwebtoken";

export class TokenService {
  generateToken = (
    payload: object,
    secretKey: string,
    options?: SignOptions,
  ): string => {
    return jwt.sign(payload, secretKey, { expiresIn: "2h", ...options });
  };

  verifyToken = <T extends object>(token: string, secretKey: string): T => {
    return jwt.verify(token, secretKey) as T;
  };

  generateRefreshToken = (): string => {
    return crypto.randomBytes(40).toString("hex");
  };

  hashToken = (token: string): string => {
    return crypto.createHash("sha256").update(token).digest("hex");
  };
}
