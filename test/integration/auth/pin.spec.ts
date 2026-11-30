import request from "supertest";
import App from "../../../src/app";
import { PinPolicy } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  loginOtp,
  mailbox,
  MOBILE,
  PIN,
  seedUser,
  verifyPin,
} from "../helpers";

describe("PIN sebagai lapisan kedua", () => {
  const { app } = new App();
  installMailSpy();

  describe("aktivasi & pengelolaan (butuh JWT)", () => {
    it("status → set (tanpa OTP): aktif, email pemberitahuan, login berikutnya minta PIN", async () => {
      await seedUser({ email: "p@example.com" });
      const login = await loginFull(app, "p@example.com", { deviceId: "d1" });
      const auth = bearer(login.body.accessToken);

      const before = await request(app).get(`${API}/auth/pin/status`).set(auth);
      expect(before.body).toMatchObject({ enabled: false, policy: "ALWAYS" });

      // Pengguna sudah login penuh (OTP email saat login), jadi PIN pertama
      // cukup dikirim bersama sesi yang sah; tidak ada OTP kedua.
      const set = await request(app)
        .post(`${API}/auth/pin/set`)
        .set(auth)
        .send({ pin: PIN });
      expect(set.status).toBe(200);
      expect(mailbox.calls.at(-1)).toMatchObject({ template: "notification" });

      const after = await request(app).get(`${API}/auth/pin/status`).set(auth);
      expect(after.body.enabled).toBe(true);

      // Login berikutnya dari device yang sama pun minta PIN (policy ALWAYS)
      const next = await loginOtp(app, "p@example.com", { deviceId: "d1" });
      expect(next.body).toEqual({
        pinRequired: true,
        pinToken: expect.any(String),
      });
      expect(next.body).not.toHaveProperty("accessToken");
    });

    it("endpoint OTP lama untuk set/remove PIN sudah tidak ada (404)", async () => {
      await seedUser({ email: "gone@example.com" });
      const auth = bearer(
        (await loginFull(app, "gone@example.com")).body.accessToken,
      );
      for (const path of [
        "/auth/pin/set/request",
        "/auth/pin/remove/request",
      ]) {
        expect(
          (await request(app).post(`${API}${path}`).set(auth)).status,
        ).toBe(404);
      }
    });

    it("ganti PIN saat sudah aktif: wajib PIN saat ini (400 bila kosong, 401 bila salah)", async () => {
      await seedUser({ email: "chg@example.com", pin: PIN });
      const auth = bearer(
        (await loginFull(app, "chg@example.com")).body.accessToken,
      );
      const none = await request(app)
        .post(`${API}/auth/pin/set`)
        .set(auth)
        .send({ pin: "135790" });
      expect(none.status).toBe(400);
      const wrong = await request(app)
        .post(`${API}/auth/pin/set`)
        .set(auth)
        .send({ pin: "135790", currentPin: "000000" });
      expect(wrong.status).toBe(401);
      const ok = await request(app)
        .post(`${API}/auth/pin/set`)
        .set(auth)
        .send({ pin: "135790", currentPin: PIN });
      expect(ok.status).toBe(200);
    });

    it("PIN lemah (berurutan/berulang) ditolak 400 dan tidak tersimpan", async () => {
      await seedUser({ email: "weak@example.com" });
      const auth = bearer(
        (await loginFull(app, "weak@example.com")).body.accessToken,
      );
      for (const weak of ["123456", "111111"]) {
        const res = await request(app)
          .post(`${API}/auth/pin/set`)
          .set(auth)
          .send({ pin: weak });
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/mudah ditebak/);
      }
      const status = await request(app).get(`${API}/auth/pin/status`).set(auth);
      expect(status.body.enabled).toBe(false);
    });

    it("format PIN bukan 6 digit → 400 dari validasi", async () => {
      await seedUser({ email: "fmt@example.com" });
      const auth = bearer(
        (await loginFull(app, "fmt@example.com")).body.accessToken,
      );
      const res = await request(app)
        .post(`${API}/auth/pin/set`)
        .set(auth)
        .send({ pin: "12ab" });
      expect(res.status).toBe(400);
    });

    it("remove: butuh PIN saat ini → PIN dihapus → login tidak minta PIN lagi", async () => {
      await seedUser({ email: "rm@example.com", pin: PIN });
      const auth = bearer(
        (await loginFull(app, "rm@example.com")).body.accessToken,
      );

      const wrong = await request(app)
        .post(`${API}/auth/pin/remove`)
        .set(auth)
        .send({ pin: "000000" });
      expect(wrong.status).toBe(401);

      const res = await request(app)
        .post(`${API}/auth/pin/remove`)
        .set(auth)
        .send({ pin: PIN });
      expect(res.status).toBe(200);

      const next = await loginOtp(app, "rm@example.com");
      expect(next.body.pinRequired).toBe(false);
      expect(next.body.accessToken).toEqual(expect.any(String));

      // PIN sudah tidak ada: menghapus lagi = 400
      const again = await request(app)
        .post(`${API}/auth/pin/remove`)
        .set(auth)
        .send({ pin: PIN });
      expect(again.status).toBe(400);
    });

    it("policy: butuh PIN benar; NEW_DEVICE → device tepercaya lewat tanpa PIN", async () => {
      await seedUser({ email: "pol@example.com", pin: PIN });
      const auth = bearer(
        (await loginFull(app, "pol@example.com", { deviceId: "trusted" })).body
          .accessToken,
      );

      const wrong = await request(app)
        .patch(`${API}/auth/pin/policy`)
        .set(auth)
        .send({ pin: "000000", policy: "NEW_DEVICE" });
      expect(wrong.status).toBe(401);

      const ok = await request(app)
        .patch(`${API}/auth/pin/policy`)
        .set(auth)
        .send({ pin: PIN, policy: "NEW_DEVICE" });
      expect(ok.status).toBe(200);

      const sameDevice = await loginOtp(app, "pol@example.com", {
        deviceId: "trusted",
      });
      expect(sameDevice.body.pinRequired).toBe(false);

      const newDevice = await loginOtp(app, "pol@example.com", {
        deviceId: "other",
      });
      expect(newDevice.body.pinRequired).toBe(true);

      const noDevice = await loginOtp(app, "pol@example.com");
      expect(noDevice.body.pinRequired).toBe(true);
    });
  });

  describe("verifikasi saat login", () => {
    it("PIN benar → token, device dipercaya; PIN salah → 401 dengan sisa percobaan", async () => {
      await seedUser({ email: "v@example.com", pin: PIN });
      const challenge = await loginOtp(app, "v@example.com", {
        deviceId: "d1",
      });
      expect(challenge.body.pinRequired).toBe(true);

      const wrong = await verifyPin(app, challenge.body.pinToken, "000000");
      expect(wrong.status).toBe(401);
      expect(wrong.body.message).toMatch(/sisa 4/);

      const ok = await verifyPin(app, challenge.body.pinToken, PIN);
      expect(ok.status).toBe(200);
      expect(ok.body.accessToken).toEqual(expect.any(String));

      const device = await prisma.trustedDevice.findFirst({
        where: { user: { email: "v@example.com" }, deviceId: "d1" },
      });
      expect(device?.revokedAt).toBeNull();
      const user = await prisma.user.findUnique({
        where: { email: "v@example.com" },
      });
      expect(user?.pinFailedAttempts).toBe(0);
    });

    it("5x PIN salah → 423 terkunci, PIN benar pun ditolak, tercatat PIN_LOCKED", async () => {
      await seedUser({ email: "lock@example.com", pin: PIN });
      const { pinToken } = (await loginOtp(app, "lock@example.com")).body;

      let last;
      for (let i = 0; i < 5; i++)
        last = await verifyPin(app, pinToken, "000000");
      expect(last!.status).toBe(423);

      const ok = await verifyPin(app, pinToken, PIN);
      expect(ok.status).toBe(423);

      const attempt = await prisma.loginAttempt.findFirst({
        where: { email: "lock@example.com", failureReason: "PIN_LOCKED" },
      });
      expect(attempt).not.toBeNull();
    });

    it("pinToken ngawur atau kosong → 401", async () => {
      expect((await verifyPin(app, "bogus", PIN)).status).toBe(401);
      const none = await request(app)
        .post(`${API}/auth/login/pin/verify`)
        .send({ pin: PIN });
      expect(none.status).toBe(401);
    });

    it("web: pinToken lewat cookie, verify tanpa body pinToken → sukses & cookie dihapus", async () => {
      await seedUser({ email: "cookie@example.com", pin: PIN });
      await request(app)
        .post(`${API}/auth/identify`)
        .send({ email: "cookie@example.com" });
      const challenge = await request(app)
        .post(`${API}/auth/login/verify-otp`)
        .send({ email: "cookie@example.com", code: mailbox.lastCode });
      expect(challenge.body).toEqual({ pinRequired: true });
      const setCookie = challenge.headers["set-cookie"] as unknown as string[];
      const pinCookie = setCookie.find((c) => c.startsWith("pinToken="))!;
      expect(pinCookie).toMatch(/HttpOnly/);

      const ok = await request(app)
        .post(`${API}/auth/login/pin/verify`)
        .set("Cookie", pinCookie.split(";")[0])
        .send({ pin: PIN });
      expect(ok.status).toBe(200);
      const after = (ok.headers["set-cookie"] as unknown as string[]).join(
        "\n",
      );
      expect(after).toMatch(/accessToken=/);
      expect(after).toMatch(/pinToken=;/);
    });
  });

  describe("lupa PIN", () => {
    it("forgot → OTP RESET_PIN → reset: PIN baru, sesi & device lain dicabut, login", async () => {
      await seedUser({ email: "forgot@example.com", pin: PIN });
      // sesi lama dari device lain
      const oldLogin = await loginFull(app, "forgot@example.com", {
        deviceId: "old",
      });
      expect(oldLogin.status).toBe(200);

      const { pinToken } = (
        await loginOtp(app, "forgot@example.com", { deviceId: "new" })
      ).body;

      const forgot = await request(app)
        .post(`${API}/auth/login/pin/forgot`)
        .set(MOBILE)
        .send({ pinToken });
      expect(forgot.status).toBe(200);
      expect(mailbox.calls.at(-1)?.subject).toMatch(/kode reset PIN/);

      // langkah 1: kode salah ditolak, kode benar menghasilkan resetToken
      const wrong = await request(app)
        .post(`${API}/auth/login/pin/reset/verify`)
        .set(MOBILE)
        .send({ pinToken, code: "000000" });
      expect(wrong.status).toBeGreaterThanOrEqual(400);

      const verify = await request(app)
        .post(`${API}/auth/login/pin/reset/verify`)
        .set(MOBILE)
        .send({ pinToken, code: mailbox.lastCode });
      expect(verify.status).toBe(200);
      expect(verify.body.resetToken).toEqual(expect.any(String));

      // langkah 2: PIN baru dengan resetToken
      const reset = await request(app)
        .post(`${API}/auth/login/pin/reset`)
        .set(MOBILE)
        .send({
          pinToken,
          resetToken: verify.body.resetToken,
          newPin: "917364",
        });
      expect(reset.status).toBe(200);
      expect(reset.body.accessToken).toEqual(expect.any(String));

      // sesi lama mati
      const refreshOld = await request(app)
        .post(`${API}/auth/refresh-token`)
        .set(MOBILE)
        .send({ refreshToken: oldLogin.body.refreshToken });
      expect(refreshOld.status).toBe(401);

      // device lama tidak lagi tepercaya, PIN baru berlaku
      const devices = await prisma.trustedDevice.findMany({
        where: { user: { email: "forgot@example.com" }, revokedAt: null },
      });
      expect(devices.map((d) => d.deviceId)).toEqual(["new"]);

      const relogin = await loginFull(
        app,
        "forgot@example.com",
        { deviceId: "x" },
        "917364",
      );
      expect(relogin.status).toBe(200);
    });
  });

  describe("lupa PIN dari sesi login", () => {
    it("forgot → verify kode → reset: sesi lain dicabut, sesi ini tetap", async () => {
      await seedUser({ email: "insession@example.com", pin: PIN });
      const other = await loginFull(app, "insession@example.com", {
        deviceId: "other",
      });
      const current = await loginFull(app, "insession@example.com", {
        deviceId: "current",
      });
      const auth = bearer(current.body.accessToken);

      const forgot = await request(app)
        .post(`${API}/auth/pin/forgot`)
        .set(auth);
      expect(forgot.status).toBe(200);

      const verify = await request(app)
        .post(`${API}/auth/pin/reset/verify`)
        .set(auth)
        .send({ code: mailbox.lastCode });
      expect(verify.status).toBe(200);

      const reset = await request(app)
        .post(`${API}/auth/pin/reset`)
        .set(auth)
        .send({ resetToken: verify.body.resetToken, newPin: "917364" });
      expect(reset.status).toBe(200);

      // sesi lain mati, sesi ini masih bisa refresh
      const refreshOther = await request(app)
        .post(`${API}/auth/refresh-token`)
        .set(MOBILE)
        .send({ refreshToken: other.body.refreshToken });
      expect(refreshOther.status).toBe(401);
      const refreshCurrent = await request(app)
        .post(`${API}/auth/refresh-token`)
        .set(MOBILE)
        .send({ refreshToken: current.body.refreshToken });
      expect(refreshCurrent.status).toBe(200);

      // PIN baru berlaku
      const relogin = await loginFull(
        app,
        "insession@example.com",
        { deviceId: "x" },
        "917364",
      );
      expect(relogin.status).toBe(200);
    });
  });

  describe("device tepercaya", () => {
    it("list + revoke: setelah dicabut, policy NEW_DEVICE minta PIN lagi", async () => {
      await seedUser({
        email: "tdev@example.com",
        pin: PIN,
        pinPolicy: PinPolicy.NEW_DEVICE,
      });
      const login = await loginFull(app, "tdev@example.com", {
        deviceId: "d1",
        deviceLabel: "Laptop",
      });
      const auth = bearer(login.body.accessToken);

      const list = await request(app)
        .get(`${API}/auth/devices?deviceId=d1`)
        .set(auth);
      expect(list.status).toBe(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({
        deviceId: "d1",
        deviceLabel: "Laptop",
        isCurrent: true,
      });

      const del = await request(app)
        .delete(`${API}/auth/devices/${list.body[0].id}`)
        .set(auth);
      expect(del.status).toBe(200);

      const next = await loginOtp(app, "tdev@example.com", { deviceId: "d1" });
      expect(next.body.pinRequired).toBe(true);
    });
  });
});
