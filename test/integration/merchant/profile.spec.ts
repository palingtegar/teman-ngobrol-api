import request from "supertest";
import App from "../../../src/app";
import { MerchantRole } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedFreePlan,
  seedUser,
} from "../helpers";

// Profil merchant (Pengaturan > Profil) dan checklist "Siapkan merchant" di konsol.
describe("Profil dan kelengkapan merchant", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  let merchant: { id: number; slug: string };
  let outletId: number;
  let subdistrictId: number;

  const member = async (
    email: string,
    role: MerchantRole,
    scopedOutlet: number | null = null,
  ) => {
    const u = await seedUser({ email });
    await prisma.merchantMember.create({
      data: {
        userId: u.id,
        merchantId: merchant.id,
        outletId: scopedOutlet,
        role,
      },
    });
    return { token: await tokenOf(email), userId: u.id };
  };

  const url = (path: string) => `${API}/merchants/mine/${merchant.slug}${path}`;
  const stepOf = (
    body: { steps: { key: string; done: boolean }[] },
    key: string,
  ) => body.steps.find((s) => s.key === key)?.done;

  beforeEach(async () => {
    const sub = await prisma.subdistrict.create({
      data: {
        code: "9999999999998",
        name: "Kel Profil",
        district: {
          create: {
            code: "99999998",
            name: "Kec Profil",
            city: {
              create: {
                code: "99998",
                name: "Kota Profil",
                type: "KOTA",
                province: { create: { code: "98", name: "Prov Profil" } },
              },
            },
          },
        },
      },
    });
    subdistrictId = sub.id;
    const m = await prisma.merchant.create({
      data: {
        slug: `profil-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Profil" }] },
        outlets: { create: [{ name: "Pusat" }] },
      },
      include: { outlets: true },
    });
    merchant = m;
    outletId = m.outlets[0].id;
  });

  afterEach(async () => {
    await prisma.outletAddress.deleteMany({
      where: { address: { subdistrict: { code: "9999999999998" } } },
    });
    await prisma.address.deleteMany({
      where: { subdistrict: { code: "9999999999998" } },
    });
    await prisma.subdistrict.deleteMany({ where: { code: "9999999999998" } });
    await prisma.district.deleteMany({ where: { code: "99999998" } });
    await prisma.city.deleteMany({ where: { code: "99998" } });
    await prisma.province.deleteMany({ where: { code: "98" } });
  });

  it("semua yang punya akses boleh membaca profil; STAFF tidak boleh mengubah", async () => {
    const staff = await member("staf-profil@example.com", MerchantRole.STAFF);
    const read = await request(app)
      .get(url("/profile"))
      .set(bearer(staff.token));
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      slug: merchant.slug,
      logoUrl: null,
      canManage: false,
    });

    const patch = await request(app)
      .patch(url("/profile"))
      .set(bearer(staff.token))
      .send({ translations: [{ locale: "id", name: "X" }] });
    expect(patch.status).toBe(403);
  });

  it("OWNER mengubah nama dan deskripsi per bahasa", async () => {
    const owner = await member("owner-profil@example.com", MerchantRole.OWNER);
    const res = await request(app)
      .patch(url("/profile"))
      .set(bearer(owner.token))
      .send({
        translations: [
          { locale: "id", name: "Toko Mawar", description: "Bunga segar" },
          { locale: "en", name: "Rose Shop", description: "Fresh flowers" },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.translations).toEqual([
      { locale: "en", name: "Rose Shop", description: "Fresh flowers" },
      { locale: "id", name: "Toko Mawar", description: "Bunga segar" },
    ]);

    // Tanpa bahasa bawaan `id` ditolak.
    const noId = await request(app)
      .patch(url("/profile"))
      .set(bearer(owner.token))
      .send({ translations: [{ locale: "en", name: "Rose" }] });
    expect(noId.status).toBe(400);
  });

  it("logo hanya dari berkas unggahan pelaku sendiri; null menghapus", async () => {
    const owner = await member("logo-profil@example.com", MerchantRole.OWNER);
    const foreign = await request(app)
      .patch(url("/profile"))
      .set(bearer(owner.token))
      .send({ logoUrl: "https://example.com/bebas.png" });
    expect(foreign.status).toBe(400);

    const logoUrl = `https://cdn.example.com/merchant-logos/${Date.now()}.png`;
    await prisma.userFile.create({
      data: {
        userId: owner.userId,
        key: `merchant-logos/${Date.now()}`,
        url: logoUrl,
        provider: "test",
      },
    });
    const ok = await request(app)
      .patch(url("/profile"))
      .set(bearer(owner.token))
      .send({ logoUrl });
    expect(ok.status).toBe(200);
    expect(ok.body.logoUrl).toBe(logoUrl);

    // Logo ikut terbaca di akses konsol (rail).
    const access = await request(app)
      .get(`${API}/merchants/mine/${merchant.slug}`)
      .set(bearer(owner.token));
    expect(access.body.logoUrl).toBe(logoUrl);

    const cleared = await request(app)
      .patch(url("/profile"))
      .set(bearer(owner.token))
      .send({ logoUrl: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.logoUrl).toBeNull();
  });

  it("checklist dihitung dari data dan terbuka lagi bila data hilang", async () => {
    const owner = await member("setup-profil@example.com", MerchantRole.OWNER);
    const get = () => request(app).get(url("/setup")).set(bearer(owner.token));

    let res = await get();
    expect(res.status).toBe(200);
    expect(stepOf(res.body, "created")).toBe(true);
    expect(stepOf(res.body, "profile")).toBe(false);
    expect(stepOf(res.body, "outlet")).toBe(false);
    expect(res.body.outletsWithoutAddress).toBe(1);
    expect(res.body.complete).toBe(false);
    // Butir "Segera" tidak ikut dihitung.
    expect(res.body.total).toBe(
      res.body.steps.filter((s: { soon: boolean }) => !s.soon).length,
    );

    // Alamat tanpa titik: butir outlet belum selesai.
    await request(app)
      .patch(url(`/outlets/${outletId}`))
      .set(bearer(owner.token))
      .send({ address: { street: "Jl. Mawar 1", subdistrictId } })
      .expect(200);
    res = await get();
    expect(stepOf(res.body, "outlet")).toBe(false);
    expect(res.body.outletsWithoutAddress).toBe(0);

    await request(app)
      .patch(url(`/outlets/${outletId}`))
      .set(bearer(owner.token))
      .send({ address: { latitude: -6.9, longitude: 107.6 } })
      .expect(200);
    await request(app)
      .patch(url("/profile"))
      .set(bearer(owner.token))
      .send({
        translations: [
          { locale: "id", name: "Toko Profil", description: "Bunga segar" },
        ],
      })
      .expect(200);
    res = await get();
    expect(stepOf(res.body, "outlet")).toBe(true);
    expect(stepOf(res.body, "profile")).toBe(true);
    expect(res.body.complete).toBe(true);

    // Outlet baru tanpa alamat membuka lagi butir outlet.
    await prisma.outlet.create({
      data: { merchantId: merchant.id, name: "Cabang 2" },
    });
    res = await get();
    expect(stepOf(res.body, "outlet")).toBe(false);
    expect(res.body.complete).toBe(false);
  });

  it("STAFF tidak boleh membuka checklist (403)", async () => {
    const staff = await member("staf-setup@example.com", MerchantRole.STAFF);
    const res = await request(app).get(url("/setup")).set(bearer(staff.token));
    expect(res.status).toBe(403);
  });

  it("daftar outlet membawa kuota dan rantai wilayah", async () => {
    await seedFreePlan({ outlets: 1 });
    const owner = await member("kuota-profil@example.com", MerchantRole.OWNER);
    await request(app)
      .patch(url(`/outlets/${outletId}`))
      .set(bearer(owner.token))
      .send({ address: { street: "Jl. Mawar 1", subdistrictId } })
      .expect(200);
    const res = await request(app)
      .get(url("/outlets"))
      .set(bearer(owner.token));
    expect(res.status).toBe(200);
    expect(res.body.usage).toEqual({ used: 1, limit: 1 });
    expect(res.body.items[0].address).toMatchObject({
      subdistrictId,
      region: "Kel Profil, Kec Profil, Kota Profil",
    });
    expect(typeof res.body.items[0].address.provinceId).toBe("number");
  });
});
