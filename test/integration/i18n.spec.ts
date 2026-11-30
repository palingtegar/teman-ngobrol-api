import request from "supertest";
import App from "../../src/app";
import {
  API,
  identify,
  installMailSpy,
  mailbox,
  MOBILE,
  seedUser,
} from "./helpers";

describe("i18n: Accept-Language", () => {
  const { app } = new App();
  installMailSpy();

  it("default id: error membawa code + message Indonesia", async () => {
    const res = await request(app).get(`${API}/users/me`);
    expect(res.status).toBe(401);
    expect(res.headers["content-language"]).toBe("id");
    expect(res.body).toEqual({
      code: "auth.token.missing",
      message: "No token provided",
    });
  });

  it("en: pesan diterjemahkan, code tetap sama", async () => {
    await seedUser({ email: "i18n@example.com" });
    await identify(app, "i18n@example.com");
    expect(mailbox.lastCode).toBeDefined();

    const res = await request(app)
      .post(`${API}/auth/login/verify-otp`)
      .set({ ...MOBILE, "Accept-Language": "en-US,en;q=0.9,id;q=0.8" })
      .send({ email: "i18n@example.com", code: "000000" });

    expect(res.status).toBe(400);
    expect(res.headers["content-language"]).toBe("en");
    expect(res.body).toEqual({
      code: "auth.otp.wrong",
      message: "Incorrect OTP code",
    });
  });

  it("en: pesan sukses ikut diterjemahkan", async () => {
    await seedUser({ email: "i18n-ok@example.com" });
    const res = await request(app)
      .post(`${API}/auth/identify`)
      .set({ "Accept-Language": "en" })
      .send({ email: "i18n-ok@example.com" });
    expect(res.status).toBe(200);
    // Subjek memuat kode (6 digit), mis. "219033 is your Teman Ngobrol login code".
    expect(mailbox.calls[0].subject).toMatch(
      /^\d{6} is your Teman Ngobrol login code$/,
    );
  });

  it("validation error: errors[] berkunci dan diterjemahkan", async () => {
    const res = await request(app)
      .post(`${API}/auth/identify`)
      .set({ "Accept-Language": "en" })
      .send({ email: "not-an-email", extra: 1 });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        {
          field: "email",
          code: "validation.isEmail",
          message: "email must be a valid email",
        },
        {
          field: "extra",
          code: "validation.notAllowed",
          message: "Field extra is not allowed",
        },
      ]),
    );
    expect(res.body.message).toContain("email must be a valid email");
  });

  it("route tidak dikenal → 404 JSON berkode, ikut bahasa", async () => {
    for (const [lang, pattern] of [
      ["en", /not found/i],
      ["id", /tidak ditemukan/i],
    ] as const) {
      const res = await request(app)
        .get(`${API}/tidak-ada`)
        .set("Accept-Language", lang);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("errors.routeNotFound");
      expect(res.body.message).toMatch(pattern);
    }
  });

  it("body JSON rusak → 400 berkode, bukan 500", async () => {
    const res = await request(app)
      .post(`${API}/auth/identify`)
      .set("Accept-Language", "en")
      .set("Content-Type", "application/json")
      .send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("errors.invalidJson");
    expect(res.body.message).toMatch(/json/i);
  });

  it("body terlalu besar → 413 berkode, ikut bahasa", async () => {
    const res = await request(app)
      .post(`${API}/auth/identify`)
      .set("Accept-Language", "en")
      .send({ email: "a@b.co", pad: "x".repeat(200_000) });
    expect(res.status).toBe(413);
    expect(res.body.code).toBe("errors.payloadTooLarge");
    expect(res.body.message).toMatch(/too large/i);
  });

  it("bahasa tidak didukung jatuh ke id", async () => {
    const res = await request(app)
      .get(`${API}/users/me`)
      .set({ "Accept-Language": "fr-FR,de;q=0.8" });
    expect(res.headers["content-language"]).toBe("id");
    expect(res.body.code).toBe("auth.token.missing");
  });
});
