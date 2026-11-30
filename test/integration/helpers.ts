import request from "supertest";
import type { Express } from "express";
import {
  AuthProvider,
  PinPolicy,
  Role,
  UserStatus,
} from "../../src/generated/prisma/client";
import { MailService } from "../../src/modules/mail/mail.service";
import prisma from "../../src/prisma";
import argon2 from "argon2";

export const API = "/api/v1";
export const PIN = "482913";

// Header ini membuat server mengembalikan token/pinToken di body (mode mobile),
// jadi test tidak perlu mengurus cookie httpOnly.
export const MOBILE = { "x-client-platform": "mobile" };

// Tangkap OTP dari MailService tanpa SMTP sungguhan.
export const mailbox: {
  lastCode?: string;
  calls: { to: string; subject: string; template: string; ctx: any }[];
} = { calls: [] };

export const installMailSpy = () => {
  beforeAll(() => {
    jest
      .spyOn(MailService.prototype, "sendEmail")
      .mockImplementation(async (to, subject, template, ctx) => {
        mailbox.calls.push({ to, subject, template, ctx });
        if ((ctx as { code?: string })?.code) {
          mailbox.lastCode = (ctx as { code: string }).code;
        }
      });
  });
  beforeEach(() => {
    mailbox.calls = [];
    mailbox.lastCode = undefined;
  });
  afterAll(() => jest.restoreAllMocks());
};

export const seedUser = async (opts: {
  email: string;
  role?: Role;
  status?: UserStatus;
  fullName?: string;
  deletedAt?: Date | null;
  pin?: string;
  pinPolicy?: PinPolicy;
}) =>
  prisma.user.create({
    data: {
      email: opts.email,
      fullName: opts.fullName ?? "Seed User",
      displayName: "Seed",
      role: opts.role ?? Role.USER,
      status: opts.status ?? UserStatus.ACTIVE,
      deletedAt: opts.deletedAt ?? null,
      pinHash: opts.pin ? await argon2.hash(opts.pin) : null,
      pinPolicy: opts.pinPolicy ?? PinPolicy.ALWAYS,
      authProviders: {
        create: { provider: AuthProvider.LOCAL, providerUid: opts.email },
      },
    },
  });

export const identify = (app: Express, email: string) =>
  request(app).post(`${API}/auth/identify`).send({ email });

// Login OTP (mode mobile). Mengembalikan response verify-otp apa adanya:
// bisa berisi token, atau { pinRequired: true, pinToken }.
export const loginOtp = async (
  app: Express,
  email: string,
  device?: { deviceId?: string; deviceLabel?: string },
) => {
  const id = await identify(app, email);
  if (id.status !== 200) return id;
  return request(app)
    .post(`${API}/auth/login/verify-otp`)
    .set(MOBILE)
    .send({ email, code: mailbox.lastCode, ...device });
};

export const verifyPin = (app: Express, pinToken: string, pin: string) =>
  request(app)
    .post(`${API}/auth/login/pin/verify`)
    .set(MOBILE)
    .send({ pinToken, pin });

// Login penuh sampai dapat token (menjawab PIN kalau diminta)
export const loginFull = async (
  app: Express,
  email: string,
  device?: { deviceId?: string; deviceLabel?: string },
  pin = PIN,
) => {
  const first = await loginOtp(app, email, device);
  if (first.body?.pinRequired) return verifyPin(app, first.body.pinToken, pin);
  return first;
};

/** Password valid (min. 8 karakter) untuk registrasi lewat API di tes. */
export const TEST_PASSWORD = "Password-123";

export const registerViaApi = async (
  app: Express,
  email: string,
  fullName = "Budi Santoso",
  device?: { deviceId?: string; deviceLabel?: string },
) => {
  const id = await identify(app, email);
  const verify = await request(app)
    .post(`${API}/auth/register/verify-otp`)
    .send({ email, code: mailbox.lastCode });
  const complete = await request(app)
    .post(`${API}/auth/register/complete`)
    .set(MOBILE)
    .send({
      registrationToken: verify.body.registrationToken,
      fullName,
      password: TEST_PASSWORD,
      passwordConfirmation: TEST_PASSWORD,
      ...device,
    });
  return { identify: id, verify, complete };
};

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
