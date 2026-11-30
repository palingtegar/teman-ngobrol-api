import request from "supertest";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedLimitDefs,
  seedUser,
} from "../helpers";

// Jenis kuota paket sebagai data: enam kunci bawaan (dibaca kode) dan kuota buatan dashboard.
describe("Jenis kuota paket", () => {
  const { app } = new App();
  installMailSpy();

  let proId = 0;

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };
  const asSuper = async () => bearer(await tokenOf("super@example.com"));
  const asAdmin = async () => bearer(await tokenOf("admin@example.com"));

  beforeEach(async () => {
    await seedLimitDefs();
    const pro = await prisma.plan.create({
      data: {
        code: "PRO",
        name: "Pro",
        rank: 2,
        limits: { outlets: 5 },
        prices: { create: [{ intervalMonths: 1, amount: 199000 }] },
      },
    });
    proId = pro.id;
    await seedUser({ email: "super@example.com", role: Role.SUPERADMIN });
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "biasa@example.com" });
  });

  const create = async (body: object, as = asSuper) =>
    request(app)
      .post(`${API}/plans/manage/limits`)
      .set(await as())
      .send(body);
  const valid = {
    key: "broadcasts_per_month",
    translations: [
      {
        locale: "id",
        name: "Broadcast per bulan",
        description: "Pesan massal.",
      },
      { locale: "en", name: "Broadcasts per month" },
    ],
    showOnCard: true,
  };
  const publicPro = async () =>
    (await request(app).get(`${API}/plans`)).body.find(
      (p: { code: string }) => p.code === "PRO",
    );

  it("publik: jenis aktif berurutan dengan nama dan keterangan (bahasa dari request)", async () => {
    const res = await request(app).get(`${API}/plans/limits`);
    expect(res.status).toBe(200);
    expect(res.body.map((d: { key: string }) => d.key)).toEqual([
      "merchants_per_user",
      "customers",
      "outlets",
      "staff",
      "programs",
      "card_designs",
    ]);
    expect(res.body[2]).toMatchObject({
      key: "outlets",
      name: "Outlet",
      showOnCard: true,
      isBuiltin: true,
    });
    const en = await request(app)
      .get(`${API}/plans/limits`)
      .set("Accept-Language", "en");
    expect(en.body[2].name).toBe("Outlets");
  });

  it("daftar admin: ADMIN boleh melihat, USER 403, tanpa token 401; memuat jumlah paket yang memakai", async () => {
    const res = await request(app)
      .get(`${API}/plans/manage/limits`)
      .set(await asAdmin());
    expect(res.status).toBe(200);
    expect(
      res.body.find((d: { key: string }) => d.key === "outlets"),
    ).toMatchObject({ plansUsing: 1, isActive: true });
    expect(
      (
        await request(app)
          .get(`${API}/plans/manage/limits`)
          .set(bearer(await tokenOf("biasa@example.com")))
      ).status,
    ).toBe(403);
    expect((await request(app).get(`${API}/plans/manage/limits`)).status).toBe(
      401,
    );
  });

  it("SUPERADMIN membuat jenis kuota; ADMIN 403; kunci kembar 409; kunci atau terjemahan salah 400", async () => {
    const res = await create(valid);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      key: "broadcasts_per_month",
      name: "Broadcast per bulan",
      isBuiltin: false,
      showOnCard: true,
      isActive: true,
      plansUsing: 0,
    });
    expect((await create(valid, asAdmin)).status).toBe(403);
    const dup = await create(valid);
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("plan.limitKeyTaken");
    for (const key of ["Outlets", "1abc", "a", "has space", "x".repeat(41)]) {
      expect((await create({ ...valid, key })).status).toBe(400);
    }
    // terjemahan id wajib
    expect(
      (
        await create({
          ...valid,
          key: "other_key",
          translations: [{ locale: "en", name: "Other" }],
        })
      ).status,
    ).toBe(400);
  });

  it("kuota baru bisa diisi di paket dan tampil di GET /plans; kunci tak dikenal 400", async () => {
    await create(valid);
    const patch = async (limits: object) =>
      request(app)
        .patch(`${API}/plans/manage/${proId}`)
        .set(await asSuper())
        .send({ limits });
    const ok = await patch({ outlets: 5, broadcasts_per_month: 100 });
    expect(ok.status).toBe(200);
    expect(ok.body.limits).toMatchObject({
      outlets: 5,
      broadcasts_per_month: 100,
      customers: null,
    });
    expect((await publicPro()).limits.broadcasts_per_month).toBe(100);

    const bad = await patch({ nope: 1 });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("plan.limitUnknown");
    const invalid = await patch({ outlets: -1 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe("plan.limitValueInvalid");
    expect((await patch({ outlets: 1.5 })).status).toBe(400);
  });

  it("jenis nonaktif disembunyikan dari tampilan tetapi nilainya tidak hilang", async () => {
    const made = await create(valid);
    const defId = made.body.id as number;
    await request(app)
      .patch(`${API}/plans/manage/${proId}`)
      .set(await asSuper())
      .send({ limits: { outlets: 5, broadcasts_per_month: 100 } });

    const off = await request(app)
      .patch(`${API}/plans/manage/limits/${defId}`)
      .set(await asSuper())
      .send({ isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.isActive).toBe(false);
    expect(await publicPro()).not.toHaveProperty("limits.broadcasts_per_month");
    // tidak lagi diterima
    expect(
      (
        await request(app)
          .patch(`${API}/plans/manage/${proId}`)
          .set(await asSuper())
          .send({ limits: { broadcasts_per_month: 1 } })
      ).status,
    ).toBe(400);
    // menyimpan kuota lain tidak menghapus nilai tersembunyi
    await request(app)
      .patch(`${API}/plans/manage/${proId}`)
      .set(await asSuper())
      .send({ limits: { outlets: 6 } });
    await request(app)
      .patch(`${API}/plans/manage/limits/${defId}`)
      .set(await asSuper())
      .send({ isActive: true });
    expect((await publicPro()).limits).toMatchObject({
      outlets: 6,
      broadcasts_per_month: 100,
    });
  });

  it("ubah nama, keterangan, urutan, dan tanda kartu; kunci tetap", async () => {
    const made = await create(valid);
    const res = await request(app)
      .patch(`${API}/plans/manage/limits/${made.body.id}`)
      .set(await asSuper())
      .send({
        translations: [
          { locale: "id", name: "Siaran per bulan", description: "Baru." },
        ],
        showOnCard: false,
        sortOrder: 5,
      });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      key: "broadcasts_per_month",
      name: "Siaran per bulan",
      description: "Baru.",
      showOnCard: false,
      sortOrder: 5,
    });
    expect(
      (
        await request(app)
          .patch(`${API}/plans/manage/limits/${made.body.id}`)
          .set(await asSuper())
          .send({ key: "renamed" })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`${API}/plans/manage/limits/999999`)
          .set(await asSuper())
          .send({ sortOrder: 1 })
      ).status,
    ).toBe(404);
  });

  it("kuota bawaan: tidak bisa dinonaktifkan atau dihapus (409), tetapi nama boleh diubah", async () => {
    const outlets = await prisma.planLimitDefinition.findUniqueOrThrow({
      where: { key: "outlets" },
    });
    const off = await request(app)
      .patch(`${API}/plans/manage/limits/${outlets.id}`)
      .set(await asSuper())
      .send({ isActive: false });
    expect(off.status).toBe(409);
    expect(off.body.code).toBe("plan.limitBuiltin");
    expect(
      (
        await request(app)
          .delete(`${API}/plans/manage/limits/${outlets.id}`)
          .set(await asSuper())
      ).status,
    ).toBe(409);
    const rename = await request(app)
      .patch(`${API}/plans/manage/limits/${outlets.id}`)
      .set(await asSuper())
      .send({ translations: [{ locale: "id", name: "Cabang" }] });
    expect(rename.status).toBe(200);
    expect(rename.body.name).toBe("Cabang");
  });

  it("hapus kuota buatan: nilainya di semua paket ikut terhapus; ADMIN 403", async () => {
    const made = await create(valid);
    await request(app)
      .patch(`${API}/plans/manage/${proId}`)
      .set(await asSuper())
      .send({ limits: { outlets: 5, broadcasts_per_month: 100 } });
    expect(
      (
        await request(app)
          .delete(`${API}/plans/manage/limits/${made.body.id}`)
          .set(await asAdmin())
      ).status,
    ).toBe(403);
    const del = await request(app)
      .delete(`${API}/plans/manage/limits/${made.body.id}`)
      .set(await asSuper());
    expect(del.status).toBe(200);
    const row = await prisma.plan.findUniqueOrThrow({ where: { id: proId } });
    expect(row.limits).toEqual({ outlets: 5 });
    expect(
      await prisma.planLimitDefinition.count({
        where: { key: "broadcasts_per_month" },
      }),
    ).toBe(0);
  });
});
