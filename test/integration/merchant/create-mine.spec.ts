import request from "supertest";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedFreePlan,
  seedUser,
  seedOrder,
} from "../helpers";

// Pengguna membuat merchant sendiri dari konsol: POST /merchants.
// Pemilik = pengguna yang login, slug dibuat dari nama, dan jumlah merchant per
// pengguna dibatasi `merchants_per_user` dari paket. Semua plan lewat checkout:
// `orderPublicId` (Invoice INITIAL lunas milik pengguna) wajib; plan FREE = Invoice Rp 0.
describe("Buat merchant oleh pengguna", () => {
  const { app } = new App();
  installMailSpy();

  let subdistrictId: number;

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  const body = (over: object = {}) => ({
    name: "Kopi Senja & Teman",
    country: "id",
    outlet: {
      name: "Cabang Utama",
      address: {
        street: "Jl. Braga 1",
        subdistrictId,
        latitude: -6.9,
        longitude: 107.6,
      },
    },
    ...over,
  });

  /**
   * Order lunas plan FREE milik pengguna ini, belum diklaim. Dibuat berbayar (bukan Rp 0)
   * supaya tes batas merchant tidak terbentur aturan "satu plan gratis per akun"
   * (diuji di billing/free-plan-once.spec.ts).
   */
  const freeInvoice = async (email: string) => {
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    const plan = await prisma.plan.findUniqueOrThrow({
      where: { code: "FREE" },
    });
    const inv = await seedOrder({
      userId: user.id,
      planId: plan.id,
      intervalMonths: 0,
      subtotal: 49000,
      total: 49000,
      paidAt: new Date(),
    });
    return inv.publicId;
  };

  /** Pengguna membuat merchant dengan Invoice FREE baru. */
  const createFor = async (email: string, over: object = {}) =>
    request(app)
      .post(`${API}/merchants`)
      .set(bearer(await tokenOf(email)))
      .send(body({ orderPublicId: await freeInvoice(email), ...over }));

  beforeEach(async () => {
    await seedFreePlan();
    const sub = await prisma.subdistrict.create({
      data: {
        code: "9999999999999",
        name: "Kel Uji",
        district: {
          create: {
            code: "99999999",
            name: "Kec Uji",
            city: {
              create: {
                code: "99999",
                name: "Kota Uji",
                type: "KOTA",
                province: { create: { code: "99", name: "Prov Uji" } },
              },
            },
          },
        },
      },
    });
    subdistrictId = sub.id;
  });

  afterEach(async () => {
    await prisma.outletAddress.deleteMany({
      where: { address: { subdistrict: { code: "9999999999999" } } },
    });
    await prisma.address.deleteMany({
      where: { subdistrict: { code: "9999999999999" } },
    });
    await prisma.subdistrict.deleteMany({ where: { code: "9999999999999" } });
    await prisma.district.deleteMany({ where: { code: "99999999" } });
    await prisma.city.deleteMany({ where: { code: "99999" } });
    await prisma.province.deleteMany({ where: { code: "99" } });
  });

  it("tanpa token -> 401", async () => {
    expect(
      (await request(app).post(`${API}/merchants`).send(body())).status,
    ).toBe(401);
  });

  it("membuat merchant dari Invoice FREE: pemilik, cabang utama beralamat, dan langganan FREE", async () => {
    const user = await seedUser({ email: "calon@example.com" });
    const res = await createFor("calon@example.com");

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ slug: "kopi-senja-dan-teman" });

    const m = await prisma.merchant.findUniqueOrThrow({
      where: { slug: "kopi-senja-dan-teman" },
      include: {
        members: true,
        translations: true,
        subscriptions: { include: { plan: true } },
        outlets: {
          include: { outletAddress: { include: { address: true } } },
        },
      },
    });
    expect(m.country).toBe("ID");
    expect(m.translations).toMatchObject([
      { locale: "id", name: "Kopi Senja & Teman" },
    ]);
    expect(m.members).toMatchObject([
      { userId: user.id, role: "OWNER", outletId: null },
    ]);
    expect(m.subscriptions).toHaveLength(1);
    expect(m.subscriptions[0]).toMatchObject({
      status: "ACTIVE",
      plan: { code: "FREE" },
    });
    expect(m.outlets).toHaveLength(1);
    expect(m.outlets[0].outletAddress?.address.street).toBe("Jl. Braga 1");
  });

  it("pemilik langsung bisa membukanya lewat /merchants/mine", async () => {
    await seedUser({ email: "calon2@example.com" });
    const token = await tokenOf("calon2@example.com");
    await createFor("calon2@example.com");
    const mine = await request(app)
      .get(`${API}/merchants/mine`)
      .set(bearer(token));
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].access).toMatchObject({
      kind: "MEMBER",
      role: "OWNER",
    });
  });

  it("slug bentrok diberi akhiran angka; slug dicadangkan dilewati", async () => {
    await seedUser({ email: "a@example.com" });
    await seedUser({ email: "b@example.com" });
    const first = await createFor("a@example.com", { name: "Toko Roti" });
    const second = await createFor("b@example.com", { name: "toko roti!" });
    expect(first.body.slug).toBe("toko-roti");
    expect(second.body.slug).toBe("toko-roti-2");

    await seedUser({ email: "c@example.com" });
    const reserved = await createFor("c@example.com", { name: "Mine" });
    expect(reserved.body.slug).toBe("mine-2");
  });

  it("batas merchants_per_user dari paket: merchant kedua ditolak (403)", async () => {
    await seedUser({ email: "batas@example.com" });
    const ok = await createFor("batas@example.com", { name: "Satu" });
    expect(ok.status).toBe(201);

    const res = await createFor("batas@example.com", { name: "Dua" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("merchant.limitReached");
    expect(await prisma.merchant.count()).toBe(1);
  });

  it("batas mengikuti angka di paket, bukan di kode", async () => {
    await prisma.plan.update({
      where: { code: "FREE" },
      data: { limits: { merchants_per_user: 2 } },
    });
    await seedUser({ email: "dua@example.com" });
    const post = (name: string) => createFor("dua@example.com", { name });
    expect((await post("Satu")).status).toBe(201);
    expect((await post("Dua")).status).toBe(201);
    expect((await post("Tiga")).status).toBe(403);
  });

  it("kunci batas tidak ada = tak terbatas", async () => {
    await prisma.plan.update({
      where: { code: "FREE" },
      data: { limits: {} },
    });
    await seedUser({ email: "bebas@example.com" });
    for (const name of ["A1", "B2", "C3"]) {
      expect((await createFor("bebas@example.com", { name })).status).toBe(201);
    }
  });

  it("merchant milik pengguna lain tidak ikut dihitung", async () => {
    await seedUser({ email: "x@example.com" });
    await seedUser({ email: "y@example.com" });
    const post = (email: string, name: string) => createFor(email, { name });
    expect((await post("x@example.com", "Milik X")).status).toBe(201);
    expect((await post("y@example.com", "Milik Y")).status).toBe(201);
  });

  it("body tidak valid -> 400 (negara, nama kosong, cabang hilang)", async () => {
    await seedUser({ email: "salah@example.com" });
    const token = await tokenOf("salah@example.com");
    const orderPublicId = await freeInvoice("salah@example.com");
    const send = (b: object) =>
      request(app).post(`${API}/merchants`).set(bearer(token)).send(b);
    const ok = (over: object) => body({ orderPublicId, ...over });
    expect((await send(ok({ country: "XYZ" }))).status).toBe(400);
    expect((await send(ok({ name: "" }))).status).toBe(400);
    expect(
      (await send({ name: "Tanpa Cabang", country: "ID", orderPublicId }))
        .status,
    ).toBe(400);
    // Tanpa orderPublicId: semua plan lewat checkout dulu.
    expect((await send(body())).status).toBe(400);
    expect(await prisma.merchant.count()).toBe(0);
  });

  it("wilayah palsu -> 404 dan tidak ada merchant yang tersisa", async () => {
    await seedUser({ email: "wilayah@example.com" });
    const res = await createFor("wilayah@example.com", {
      outlet: {
        name: "X",
        address: {
          street: "x",
          subdistrictId: 2_000_000_000,
          latitude: 1,
          longitude: 1,
        },
      },
    });
    expect(res.status).toBe(404);
    expect(await prisma.merchant.count()).toBe(0);
  });

  it("jalur admin memakai plan dari Order dan tidak kena batas pemilik", async () => {
    const owner = await seedUser({ email: "pemilik-admin@example.com" });
    await seedUser({ email: "staf-platform@example.com", role: Role.ADMIN });
    const admin = await tokenOf("staf-platform@example.com");
    const plan = await prisma.plan.findUniqueOrThrow({
      where: { code: "FREE" },
    });
    const create = async (slug: string) =>
      request(app)
        .post(`${API}/merchants/manage`)
        .set(bearer(admin))
        .send({
          slug,
          claimCode: (
            await seedOrder({
              planId: plan.id,
              intervalMonths: 0,
              subtotal: 49000,
              total: 49000,
            })
          ).claimCode,
          translations: [{ locale: "id", name: slug }],
          ownerEmail: "pemilik-admin@example.com",
          outlet: body().outlet,
        });
    expect((await create("bantuan-satu")).status).toBe(201);
    expect((await create("bantuan-dua")).status).toBe(201);
    const subs = await prisma.subscription.findMany({
      where: { merchant: { members: { some: { userId: owner.id } } } },
    });
    expect(subs).toHaveLength(2);
  });

  describe("cek slug dan slug pilihan", () => {
    const check = (token: string, slug: string) =>
      request(app)
        .get(`${API}/merchants/slug-check`)
        .query({ slug })
        .set(bearer(token));

    const seedMerchant = (slug: string) =>
      prisma.merchant.create({
        data: {
          slug,
          translations: { create: [{ locale: "id", name: slug }] },
          outlets: { create: [{ name: "Pusat" }] },
        },
      });

    it("tanpa token -> 401; slug kosong atau tidak valid -> 400", async () => {
      expect(
        (
          await request(app)
            .get(`${API}/merchants/slug-check`)
            .query({ slug: "x" })
        ).status,
      ).toBe(401);
      await seedUser({ email: "cek0@example.com" });
      const token = await tokenOf("cek0@example.com");
      expect((await check(token, "")).status).toBe(400);
      expect((await check(token, "Tidak Valid!")).status).toBe(400);
      expect((await check(token, "-awal")).status).toBe(400);
    });

    it("slug bebas: tersedia dan tanpa saran", async () => {
      await seedUser({ email: "cek1@example.com" });
      const res = await check(await tokenOf("cek1@example.com"), "kopi-senja");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        slug: "kopi-senja",
        available: true,
        suggestions: [],
      });
    });

    it("sudah dipakai: tidak tersedia dan tiga saran bernomor yang masih bebas", async () => {
      await seedMerchant("kopi-senja");
      await seedMerchant("kopi-senja-2");
      await seedUser({ email: "cek2@example.com" });
      const res = await check(await tokenOf("cek2@example.com"), "kopi-senja");
      expect(res.body).toEqual({
        slug: "kopi-senja",
        available: false,
        suggestions: ["kopi-senja-3", "kopi-senja-4", "kopi-senja-5"],
      });
    });

    it("slug merchant yang sudah dihapus tetap dianggap terpakai", async () => {
      const m = await seedMerchant("toko-lama");
      await prisma.merchant.update({
        where: { id: m.id },
        data: { deletedAt: new Date(), isActive: false },
      });
      await seedUser({ email: "cek3@example.com" });
      const res = await check(await tokenOf("cek3@example.com"), "toko-lama");
      expect(res.body.available).toBe(false);
    });

    it("slug dicadangkan tidak tersedia", async () => {
      await seedUser({ email: "cek4@example.com" });
      const res = await check(await tokenOf("cek4@example.com"), "new");
      expect(res.body).toMatchObject({ slug: "new", available: false });
      expect(res.body.suggestions[0]).toBe("new-2");
    });

    it("slug pilihan dipakai apa adanya", async () => {
      await seedMerchant("pilih-saya");
      await seedUser({ email: "pilih@example.com" });
      const res = await createFor("pilih@example.com", {
        name: "Pilih Saya",
        slug: "pilih-saya-3",
      });
      expect(res.status).toBe(201);
      expect(res.body.slug).toBe("pilih-saya-3");
    });

    it("slug pilihan yang sudah dipakai -> 409, dicadangkan -> 400, format salah -> 400", async () => {
      await seedMerchant("sudah-ada");
      await seedUser({ email: "pilih2@example.com" });
      // Invoice yang ditolak tetap menunggu, jadi satu Invoice cukup untuk semua percobaan.
      const token = await tokenOf("pilih2@example.com");
      const orderPublicId = await freeInvoice("pilih2@example.com");
      const send = (slug: string) =>
        request(app)
          .post(`${API}/merchants`)
          .set(bearer(token))
          .send(body({ slug, orderPublicId }));
      const taken = await send("sudah-ada");
      expect(taken.status).toBe(409);
      expect(taken.body.code).toBe("merchant.slugTaken");
      expect((await send("manage")).status).toBe(400);
      expect((await send("Tidak Valid!")).status).toBe(400);
      expect(
        await prisma.merchant.count({ where: { slug: "sudah-ada" } }),
      ).toBe(1);
      expect(await prisma.merchant.count()).toBe(1);
    });
  });
});
