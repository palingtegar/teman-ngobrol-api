import request from "supertest";
import App from "../../../src/app";
import { UserStatus } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  identify,
  installMailSpy,
  loginOtp,
  mailbox,
  seedUser,
} from "../helpers";

describe("Login OTP (tanpa PIN)", () => {
  const { app } = new App();
  installMailSpy();

  it("mobile: OTP benar → 200, token di body, pinRequired=false", async () => {
    await seedUser({ email: "a@example.com" });
    const res = await loginOtp(app, "a@example.com", { deviceId: "d1" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      pinRequired: false,
      email: "a@example.com",
    });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.headers["set-cookie"]).toBeUndefined();

    const attempt = await prisma.loginAttempt.findFirst({
      where: { email: "a@example.com" },
    });
    expect(attempt?.status).toBe("SUCCESS");
  });

  it("web: OTP benar → cookie httpOnly, token tidak di body", async () => {
    await seedUser({ email: "web@example.com" });
    await identify(app, "web@example.com");
    const res = await request(app)
      .post(`${API}/auth/login/verify-otp`)
      .send({ email: "web@example.com", code: mailbox.lastCode });

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("accessToken");
    const cookies = (res.headers["set-cookie"] as unknown as string[]).join(
      "\n",
    );
    expect(cookies).toMatch(/accessToken=.*HttpOnly/);
    expect(cookies).toMatch(/refreshToken=.*Path=\/api\/v1\/auth.*HttpOnly/);
  });

  it("OTP salah → 400 dan tercatat OTP_INVALID; 5x salah → kode hangus", async () => {
    await seedUser({ email: "b@example.com" });
    await identify(app, "b@example.com");
    const wrong = () =>
      request(app)
        .post(`${API}/auth/login/verify-otp`)
        .set({ "x-client-platform": "mobile" })
        .send({ email: "b@example.com", code: "000000" });

    const first = await wrong();
    expect(first.status).toBe(400);
    const attempt = await prisma.loginAttempt.findFirst({
      where: { email: "b@example.com" },
    });
    expect(attempt).toMatchObject({
      status: "FAILED",
      failureReason: "OTP_INVALID",
    });

    for (let i = 0; i < 4; i++) await wrong();
    const correct = await request(app)
      .post(`${API}/auth/login/verify-otp`)
      .set({ "x-client-platform": "mobile" })
      .send({ email: "b@example.com", code: mailbox.lastCode });
    // Lima kegagalan dalam satu email + IP mengunci login (penghitung bersama OTP dan password).
    expect(correct.status).toBe(429);
    expect(correct.body.message).toMatch(/percobaan masuk yang gagal/);
  });

  it("OTP dipakai dua kali → kedua kali 400", async () => {
    await seedUser({ email: "once@example.com" });
    const ok = await loginOtp(app, "once@example.com");
    expect(ok.status).toBe(200);
    const again = await request(app)
      .post(`${API}/auth/login/verify-otp`)
      .send({ email: "once@example.com", code: mailbox.lastCode });
    expect(again.status).toBe(400);
  });

  it("email tidak terdaftar: identify=REGISTER, verify-otp LOGIN → 400", async () => {
    const id = await identify(app, "ghost@example.com");
    expect(id.body).toEqual({ mode: "REGISTER" });
    const res = await request(app)
      .post(`${API}/auth/login/verify-otp`)
      .send({ email: "ghost@example.com", code: mailbox.lastCode });
    expect(res.status).toBe(400);
  });

  it("akun SUSPENDED → identify 403; soft-deleted → mode REGISTER", async () => {
    await seedUser({ email: "s@example.com", status: UserStatus.SUSPENDED });
    expect((await identify(app, "s@example.com")).status).toBe(403);

    await seedUser({ email: "d@example.com", deletedAt: new Date() });
    expect((await identify(app, "d@example.com")).body).toEqual({
      mode: "REGISTER",
    });
  });

  it("login dari device kedua → email 'perangkat baru'; device pertama tidak", async () => {
    await seedUser({ email: "dev@example.com" });
    await loginOtp(app, "dev@example.com", { deviceId: "first" });
    expect(
      mailbox.calls.filter((c) => c.template === "notification"),
    ).toHaveLength(0);

    await loginOtp(app, "dev@example.com", {
      deviceId: "second",
      deviceLabel: "HP",
    });
    await new Promise((r) => setTimeout(r, 50));
    const notices = mailbox.calls.filter((c) => c.template === "notification");
    expect(notices).toHaveLength(1);
    expect(notices[0].ctx.body).toMatch(/HP/);
  });
});
