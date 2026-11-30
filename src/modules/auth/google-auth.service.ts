import { getLocale } from "../../i18n";
import { AuthProvider, User } from "../../generated/prisma/client";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { injectable } from "tsyringe";
import { env } from "../../config";
import { ApiError } from "../../utils/api-error";
import { getFirstName } from "../../utils/display-name";
import { PrismaService } from "../prisma/prisma.service";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const STATE_EXPIRES_IN = "10m";

interface GoogleProfile {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
}

interface OAuthStatePayload {
  nonce: string;
  purpose: "google_oauth";
}

@injectable()
export class GoogleAuthService {
  constructor(private readonly prisma: PrismaService) {}

  getAuthUrl = (): string => {
    const { GOOGLE_CLIENT_ID, GOOGLE_CALLBACK_URL, JWT_SECRET } = env();

    if (!GOOGLE_CLIENT_ID || !GOOGLE_CALLBACK_URL) {
      throw new ApiError("auth.google.notConfigured", 503);
    }

    const state = jwt.sign(
      {
        nonce: crypto.randomBytes(16).toString("hex"),
        purpose: "google_oauth",
      },
      JWT_SECRET,
      { expiresIn: STATE_EXPIRES_IN, algorithm: "HS256" },
    );

    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: GOOGLE_CALLBACK_URL,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "select_account",
      state,
    });

    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
  };

  verifyState = (state: string): void => {
    try {
      const payload = jwt.verify(state, env().JWT_SECRET, {
        algorithms: ["HS256"],
      }) as OAuthStatePayload;

      if (payload.purpose !== "google_oauth") {
        throw new Error("Invalid state purpose");
      }
    } catch {
      throw new ApiError("auth.google.stateInvalid", 400);
    }
  };

  getOrCreateUser = async (code: string): Promise<User> => {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL } =
      env();

    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_CALLBACK_URL) {
      throw new ApiError("auth.google.notConfigured", 503);
    }

    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_CALLBACK_URL,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      throw new ApiError("auth.google.authFailed", 400);
    }

    const { access_token } = (await tokenRes.json()) as {
      access_token: string;
    };

    const profileRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${access_token}` },
    });

    if (!profileRes.ok) {
      throw new ApiError("auth.google.profileFailed", 400);
    }

    const profile = (await profileRes.json()) as GoogleProfile;

    if (!profile.email) {
      throw new ApiError("auth.google.noEmail", 400);
    }

    const existingProvider = await this.prisma.userAuthProvider.findFirst({
      where: { provider: AuthProvider.GOOGLE, providerUid: profile.sub },
      include: { user: true },
    });

    if (existingProvider) {
      return existingProvider.user;
    }

    const existingUser = await this.prisma.user.findFirst({
      where: { email: profile.email, deletedAt: null },
    });

    if (existingUser) {
      await this.prisma.userAuthProvider.create({
        data: {
          userId: existingUser.id,
          provider: AuthProvider.GOOGLE,
          providerUid: profile.sub,
        },
      });
      return existingUser;
    }

    const newUser = await this.prisma.user.create({
      data: {
        email: profile.email,
        fullName: profile.name,
        displayName: getFirstName(profile.name),
        avatarUrl: profile.picture,
        // Bahasa awal = Accept-Language browser saat callback Google.
        locale: getLocale(),
        authProviders: {
          create: { provider: AuthProvider.GOOGLE, providerUid: profile.sub },
        },
      },
    });

    return newUser;
  };
}
