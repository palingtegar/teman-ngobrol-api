import request from "supertest";
import App from "../../../src/app";
import { UserStatus } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  identify,
  MOBILE,
  installMailSpy,
  mailbox,
  registerViaApi,
  seedUser,
  TEST_PASSWORD,
} from "../helpers";

describe("Registrasi (identify → verify-otp → complete dengan password)", () => {
  const { app } = new App();
  installMailSpy();

  it("email baru: REGISTER → OTP → complete 201 dengan token, tanpa PIN", async () => {
    const {
      identify: id,
      verify,
      complete,
    } = await registerViaApi(app, "baru@example.com", "Budi Santoso", {
      deviceId: "dev-1",
      deviceLabel: "Laptop",
    });

    expect(id.status).toBe(200);
    expect(id.body).toEqual({ mode: "REGISTER" });
    expect(mailbox.calls).toHaveLength(1);
    expect(mailbox.calls[0].template).toBe("otp");

    expect(verify.status).toBe(200);
    expect(verify.body.registrationToken).toEqual(expect.any(String));

    expect(complete.status).toBe(201);
    expect(complete.body).toMatchObject({
      email: "baru@example.com",
      fullName: "Budi Santoso",
      displayName: "Budi",
      role: "USER",
      pinPolicy: "ALWAYS",
      locale: "id",
    });
    expect(complete.body).not.toHaveProperty("pinHash");
    expect(complete.body).not.toHaveProperty("password");
    expect(complete.body.accessToken).toEqual(expect.any(String));

    const device = await prisma.trustedDevice.findFirst({
      where: { user: { email: "baru@example.com" } },
    });
    expect(device).toMatchObject({ deviceId: "dev-1", deviceLabel: "Laptop" });
  });

  it("bahasa akun baru = Accept-Language saat mendaftar", async () => {
    await identify(app, "english@example.com");
    const verify = await request(app)
      .post(`${API}/auth/register/verify-otp`)
      .send({ email: "english@example.com", code: mailbox.lastCode });
    const complete = await request(app)
      .post(`${API}/auth/register/complete`)
      .set({ ...MOBILE, "Accept-Language": "en-US,en;q=0.9" })
      .send({
        registrationToken: verify.body.registrationToken,
        fullName: "Jane Doe",
        password: TEST_PASSWORD,
        passwordConfirmation: TEST_PASSWORD,
      });
    expect(complete.status).toBe(201);
    expect(complete.body.locale).toBe("en");
  });

  it("konfirmasi password beda → 400; tanpa password → 400", async () => {
    await identify(app, "p@example.com");
    const verify = await request(app)
      .post(`${API}/auth/register/verify-otp`)
      .send({ email: "p@example.com", code: mailbox.lastCode });
    const complete = (body: object) =>
      request(app)
        .post(`${API}/auth/register/complete`)
        .send({ registrationToken: verify.body.registrationToken, ...body });

    const mismatch = await complete({
      fullName: "P",
      password: TEST_PASSWORD,
      passwordConfirmation: "Lain-12345",
    });
    expect(mismatch.status).toBe(400);

    const missing = await complete({ fullName: "P" });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/password/i);
  });

  it("OTP salah → 400", async () => {
    await identify(app, "salah@example.com");
    const res = await request(app)
      .post(`${API}/auth/register/verify-otp`)
      .send({ email: "salah@example.com", code: "000000" });
    expect(res.status).toBe(400);
  });

  it("email sudah terdaftar → identify=LOGIN dan OTP LOGIN terkirim", async () => {
    await seedUser({ email: "lama@example.com" });
    const res = await identify(app, "lama@example.com");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mode: "LOGIN" });
    expect(mailbox.calls[0].subject).toMatch(/kode login/);
  });

  it("akun SUSPENDED → identify 403, tidak ada OTP", async () => {
    await seedUser({
      email: "suspend@example.com",
      status: UserStatus.SUSPENDED,
    });
    const res = await identify(app, "suspend@example.com");
    expect(res.status).toBe(403);
    expect(mailbox.calls).toHaveLength(0);
  });

  it("akun soft-deleted (pernah punya PIN) daftar ulang → aktif lagi, PIN bersih", async () => {
    const old = await seedUser({
      email: "hapus@example.com",
      fullName: "Nama Lama",
      deletedAt: new Date(),
      status: UserStatus.INACTIVE,
      pin: "482913",
    });

    const {
      identify: id,
      verify,
      complete,
    } = await registerViaApi(app, "hapus@example.com", "Nama Baru");

    expect(id.body).toEqual({ mode: "REGISTER" });
    expect(verify.body.fullName).toBe("Nama Lama");
    expect(complete.status).toBe(201);
    expect(complete.body.id).toBe(old.id);

    const revived = await prisma.user.findUnique({ where: { id: old.id } });
    expect(revived).toMatchObject({
      deletedAt: null,
      status: UserStatus.ACTIVE,
      fullName: "Nama Baru",
      pinHash: null,
    });
  });

  it("resend OTP: cooldown 60 detik → 429", async () => {
    await identify(app, "resend@example.com");
    const res = await request(app)
      .post(`${API}/auth/otp/resend`)
      .send({ email: "resend@example.com", purpose: "REGISTER" });
    expect(res.status).toBe(429);
  });
});
