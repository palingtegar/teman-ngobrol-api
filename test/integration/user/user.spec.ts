import request from "supertest";
import App from "../../../src/app";
import { Role, UserStatus } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  identify,
  installMailSpy,
  loginFull,
  MOBILE,
  seedUser,
} from "../helpers";

describe("User & account management", () => {
  const { app } = new App();
  installMailSpy();

  const loginAs = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body as {
      id: number;
      accessToken: string;
      refreshToken: string;
    };
  };

  it("GET /users/me → profil tanpa kolom PIN", async () => {
    await seedUser({ email: "me@example.com", pin: "482913" });
    const me = await loginAs("me@example.com");
    const res = await request(app)
      .get(`${API}/users/me`)
      .set(bearer(me.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.email).toBe("me@example.com");
    expect(res.body).not.toHaveProperty("pinHash");
    expect(res.body).not.toHaveProperty("pinFailedAttempts");
    expect(res.body.pinPolicy).toBe("ALWAYS");
  });

  it("PATCH /users/me locale: en tersimpan, kode tak dikenal dan null → 400", async () => {
    await seedUser({ email: "lang@example.com" });
    const me = await loginAs("lang@example.com");
    const ok = await request(app)
      .patch(`${API}/users/me`)
      .set(bearer(me.accessToken))
      .send({ locale: "en" });
    expect(ok.status).toBe(200);
    expect(ok.body.locale).toBe("en");
    for (const locale of ["fr", null]) {
      const bad = await request(app)
        .patch(`${API}/users/me`)
        .set(bearer(me.accessToken))
        .send({ locale });
      expect(bad.status).toBe(400);
    }
    const db = await prisma.user.findUnique({ where: { id: me.id } });
    expect(db?.locale).toBe("en");
  });

  it("tanpa token → 401", async () => {
    expect((await request(app).get(`${API}/users/me`)).status).toBe(401);
  });

  it("PATCH /users/me: role/pinHash di body ditolak 400, tidak tersimpan", async () => {
    await seedUser({ email: "mass@example.com" });
    const me = await loginAs("mass@example.com");
    const res = await request(app)
      .patch(`${API}/users/me`)
      .set(bearer(me.accessToken))
      .send({ fullName: "Nama Baru", role: "SUPERADMIN", pinHash: "x" });
    expect(res.status).toBe(400);
    const db = await prisma.user.findUnique({ where: { id: me.id } });
    expect(db?.role).toBe(Role.USER);
    expect(db?.fullName).toBe("Seed User");
  });

  it("USER biasa akses endpoint admin → 403", async () => {
    await seedUser({ email: "u@example.com" });
    const me = await loginAs("u@example.com");
    expect(
      (await request(app).get(`${API}/users`).set(bearer(me.accessToken)))
        .status,
    ).toBe(403);
  });

  describe("admin", () => {
    let adminToken: string;
    let superToken: string;
    let target: { id: number };

    beforeEach(async () => {
      await seedUser({ email: "admin@example.com", role: Role.ADMIN });
      await seedUser({ email: "super@example.com", role: Role.SUPERADMIN });
      target = await seedUser({ email: "target@example.com" });
      adminToken = (await loginAs("admin@example.com")).accessToken;
      superToken = (await loginAs("super@example.com")).accessToken;
    });

    it("modul Users khusus SUPERADMIN: ADMIN 403 di semua rute pengelolaan, /users/me tetap boleh", async () => {
      const get = (path: string) =>
        request(app).get(`${API}${path}`).set(bearer(adminToken));
      expect((await get("/users")).status).toBe(403);
      expect((await get("/users/stats")).status).toBe(403);
      expect((await get(`/users/${target.id}`)).status).toBe(403);
      expect(
        (
          await request(app)
            .patch(`${API}/users/${target.id}`)
            .set(bearer(adminToken))
            .send({ status: "SUSPENDED" })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`${API}/users/${target.id}`)
            .set(bearer(adminToken))
        ).status,
      ).toBe(403);
      expect((await get("/users/me")).status).toBe(200);
    });

    it("merchantIds di body PATCH tidak lagi dikenal → 400 (admin tidak terikat merchant)", async () => {
      const res = await request(app)
        .patch(`${API}/users/${target.id}`)
        .set(bearer(superToken))
        .send({ role: "ADMIN", merchantIds: [1] });
      expect(res.status).toBe(400);
      expect(
        (await prisma.user.findUnique({ where: { id: target.id } }))?.role,
      ).toBe("USER");
    });

    it("GET /users: list + meta; take>100 dan sortBy=pinHash ditolak", async () => {
      const ok = await request(app)
        .get(`${API}/users?take=2`)
        .set(bearer(superToken));
      expect(ok.status).toBe(200);
      expect(ok.body.data).toHaveLength(2);
      expect(ok.body.meta).toMatchObject({
        total: 3,
        perPage: 2,
        totalPages: 2,
      });
      expect(ok.body.data[0]).not.toHaveProperty("pinHash");
      expect(
        (
          await request(app)
            .get(`${API}/users?take=1000`)
            .set(bearer(superToken))
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .get(`${API}/users?sortBy=pinHash`)
            .set(bearer(superToken))
        ).status,
      ).toBe(400);
    });

    it("GET /users/:id → detail dengan provider dan device tepercaya, tanpa pinHash", async () => {
      const res = await request(app)
        .get(`${API}/users/${target.id}`)
        .set(bearer(superToken));
      expect(res.status).toBe(200);
      expect(res.body.authProviders[0]).toMatchObject({ provider: "LOCAL" });
      expect(res.body).toHaveProperty("trustedDevices");
      expect(res.body).not.toHaveProperty("pinHash");
      expect(res.body).not.toHaveProperty("passwordHash");
      expect(res.body).toMatchObject({
        hasPassword: expect.any(Boolean),
        merchantMemberships: [],
      });
      expect(
        (await request(app).get(`${API}/users/abc`).set(bearer(superToken)))
          .status,
      ).toBe(400);
    });

    it("GET /users/:id → hasPassword mengikuti password_hash, keanggotaan merchant memuat peran, nama, dan outlet", async () => {
      const merchant = await prisma.merchant.create({
        data: {
          slug: `anggota-${Date.now()}`,
          translations: { create: [{ locale: "id", name: "Toko Anggota" }] },
          outlets: { create: [{ name: "Cabang Satu" }] },
        },
        include: { outlets: true },
      });
      await prisma.user.update({
        where: { id: target.id },
        data: { passwordHash: "argon2-hash-uji" },
      });
      await prisma.merchantMember.createMany({
        data: [
          { userId: target.id, merchantId: merchant.id, role: "OWNER" },
          {
            userId: target.id,
            merchantId: merchant.id,
            outletId: merchant.outlets[0].id,
            role: "STAFF",
          },
        ],
      });

      const res = await request(app)
        .get(`${API}/users/${target.id}`)
        .set(bearer(superToken));

      expect(res.status).toBe(200);
      expect(res.body.hasPassword).toBe(true);
      expect(res.body).not.toHaveProperty("passwordHash");
      expect(res.body.merchantIds).toEqual([merchant.id]);
      expect(res.body.merchantMemberships).toEqual([
        {
          id: expect.any(Number),
          role: "OWNER",
          merchant: {
            id: merchant.id,
            slug: merchant.slug,
            name: "Toko Anggota",
          },
          outlet: null,
        },
        {
          id: expect.any(Number),
          role: "STAFF",
          merchant: {
            id: merchant.id,
            slug: merchant.slug,
            name: "Toko Anggota",
          },
          outlet: { id: merchant.outlets[0].id, name: "Cabang Satu" },
        },
      ]);
    });

    it("ADMIN tidak boleh menaikkan peran (403); SUPERADMIN menaikkan USER → ADMIN tanpa merchant dan sesinya dicabut", async () => {
      expect(
        (
          await request(app)
            .patch(`${API}/users/${target.id}`)
            .set(bearer(adminToken))
            .send({ role: "ADMIN" })
        ).status,
      ).toBe(403);

      const ok = await request(app)
        .patch(`${API}/users/${target.id}`)
        .set(bearer(superToken))
        .send({ role: "ADMIN" });
      expect(ok.status).toBe(200);
      expect(ok.body.role).toBe("ADMIN");
      expect(
        await prisma.merchantMember.count({ where: { userId: target.id } }),
      ).toBe(0);
    });

    it("PATCH /users/:id role/status null → 400, bukan 500; data tidak berubah", async () => {
      for (const body of [{ role: null }, { status: null }]) {
        const res = await request(app)
          .patch(`${API}/users/${target.id}`)
          .set(bearer(superToken))
          .send(body);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe("VALIDATION_ERROR");
      }
      const db = await prisma.user.findUnique({ where: { id: target.id } });
      expect(db?.role).toBe(Role.USER);
      expect(db?.status).toBe(UserStatus.ACTIVE);
    });

    it("PATCH /users/me: displayName/phone null → dikosongkan; fullName null → 400", async () => {
      const me = await loginAs("target@example.com");
      await prisma.user.update({
        where: { id: target.id },
        data: { displayName: "Lama", phone: "0811" },
      });
      const cleared = await request(app)
        .patch(`${API}/users/me`)
        .set(bearer(me.accessToken))
        .send({ displayName: null, phone: null });
      expect(cleared.status).toBe(200);
      expect(cleared.body.displayName).toBeNull();
      expect(cleared.body.phone).toBeNull();

      const rejected = await request(app)
        .patch(`${API}/users/me`)
        .set(bearer(me.accessToken))
        .send({ fullName: null });
      expect(rejected.status).toBe(400);
    });

    it("SUPERADMIN suspend USER → sesi dicabut, refresh 401, identify 403", async () => {
      const victim = await loginAs("target@example.com");
      const res = await request(app)
        .patch(`${API}/users/${target.id}`)
        .set(bearer(superToken))
        .send({ status: "SUSPENDED" });
      expect(res.status).toBe(200);

      const refresh = await request(app)
        .post(`${API}/auth/refresh-token`)
        .set(MOBILE)
        .send({ refreshToken: victim.refreshToken });
      expect(refresh.status).toBe(401);
      expect((await identify(app, "target@example.com")).status).toBe(403);
    });

    it("ADMIN hapus SUPERADMIN → 403; SUPERADMIN hapus USER → soft delete + identify jadi REGISTER", async () => {
      const superUser = await prisma.user.findUniqueOrThrow({
        where: { email: "super@example.com" },
      });
      expect(
        (
          await request(app)
            .delete(`${API}/users/${superUser.id}`)
            .set(bearer(adminToken))
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .delete(`${API}/users/${target.id}`)
            .set(bearer(superToken))
        ).status,
      ).toBe(200);
      const db = await prisma.user.findUnique({ where: { id: target.id } });
      expect(db?.deletedAt).not.toBeNull();
      expect(db?.status).toBe(UserStatus.INACTIVE);
      expect((await identify(app, "target@example.com")).body).toEqual({
        mode: "REGISTER",
      });
    });

    it("superadmin tidak bisa hapus akun sendiri → 400", async () => {
      const admin = await prisma.user.findUniqueOrThrow({
        where: { email: "super@example.com" },
      });
      expect(
        (
          await request(app)
            .delete(`${API}/users/${admin.id}`)
            .set(bearer(superToken))
        ).status,
      ).toBe(400);
    });
  });
});
