import request from "supertest";
import App from "../../../src/app";
import { MerchantRole, Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedFreePlan,
  seedUser,
} from "../helpers";

// Cabang (outlet) dikelola dari konsol: /merchants/mine/:slug/outlets.
// Izin: pengurus platform, OWNER, dan MANAGER seluruh bisnis; STAFF dan orang luar ditolak.
describe("Cabang merchant", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  let merchant: { id: number; slug: string };
  let firstOutlet: number;
  let subdistrictId: number;

  const member = async (
    email: string,
    role: MerchantRole,
    outletId: number | null = null,
  ) => {
    const u = await seedUser({ email });
    await prisma.merchantMember.create({
      data: { userId: u.id, merchantId: merchant.id, outletId, role },
    });
    return tokenOf(email);
  };

  const subscribe = async (code: string, limitsOverride?: object) => {
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code } });
    await prisma.subscription.deleteMany({
      where: { merchantId: merchant.id },
    });
    await prisma.subscription.create({
      data: { merchantId: merchant.id, planId: plan.id, limitsOverride },
    });
  };

  const url = (path = "") =>
    `${API}/merchants/mine/${merchant.slug}/outlets${path}`;
  const body = (over: object = {}) => ({
    name: "Cabang Baru",
    address: {
      street: "Jl. Cabang 1",
      subdistrictId,
      latitude: -6.9,
      longitude: 107.6,
    },
    ...over,
  });

  beforeEach(async () => {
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
    const m = await prisma.merchant.create({
      data: {
        slug: `cabang-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Cabang" }] },
        outlets: { create: [{ name: "Pusat" }] },
      },
      include: { outlets: true },
    });
    merchant = m;
    firstOutlet = m.outlets[0].id;

    // Batas outlet datang dari paket: FREE 1, PRO 5. Merchant uji berlangganan PRO
    // supaya tes pengelolaan bebas menambah cabang; batasnya diuji di blok tersendiri.
    await seedFreePlan({ outlets: 1 });
    await prisma.plan.create({
      data: { code: "PRO", name: "Pro", limits: { outlets: 5 }, rank: 2 },
    });
    await subscribe("PRO");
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
    expect((await request(app).get(url())).status).toBe(401);
  });

  it("STAFF dan orang luar tidak boleh mengelola (403)", async () => {
    const staff = await member("staf@example.com", MerchantRole.STAFF);
    await seedUser({ email: "luar@example.com" });
    const outsider = await tokenOf("luar@example.com");

    expect((await request(app).get(url()).set(bearer(staff))).status).toBe(403);
    expect(
      (await request(app).post(url()).set(bearer(staff)).send(body())).status,
    ).toBe(403);
    expect((await request(app).get(url()).set(bearer(outsider))).status).toBe(
      403,
    );
  });

  it("MANAGER yang dibatasi satu cabang tidak boleh mengelola cabang (403)", async () => {
    const scoped = await member(
      "mgr-scoped@example.com",
      MerchantRole.MANAGER,
      firstOutlet,
    );
    expect(
      (await request(app).post(url()).set(bearer(scoped)).send(body())).status,
    ).toBe(403);
  });

  it("alamat global: koordinat opsional dan berpasangan", async () => {
    const owner = await member("pemilik-koord@example.com", MerchantRole.OWNER);
    const addr = { street: "Jl. Tanpa Pin 1", subdistrictId };

    const half = await request(app)
      .post(url())
      .set(bearer(owner))
      .send(body({ address: { ...addr, latitude: -6.9 } }));
    expect(half.status).toBe(400);

    const created = await request(app)
      .post(url())
      .set(bearer(owner))
      .send(body({ address: addr }));
    expect(created.status).toBe(201);
    expect(created.body.address).toMatchObject({
      street: "Jl. Tanpa Pin 1",
      latitude: null,
      longitude: null,
      notifyRadiusM: 200,
    });

    // Radius milik OutletAddress, koordinat milik Address (boleh kosong).
    const link = await prisma.outletAddress.findUniqueOrThrow({
      where: { outletId: created.body.id },
      include: { address: true },
    });
    expect(link.notifyRadiusM).toBe(200);
    expect(link.address.latitude).toBeNull();
  });

  it("OWNER: tambah, daftar, ubah (termasuk alamat), lalu hapus cabang", async () => {
    const owner = await member("pemilik@example.com", MerchantRole.OWNER);

    const created = await request(app)
      .post(url())
      .set(bearer(owner))
      .send(body({ timezone: "Asia/Makassar" }));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: "Cabang Baru",
      timezone: "Asia/Makassar",
      isActive: true,
      address: { street: "Jl. Cabang 1", latitude: -6.9, notifyRadiusM: 200 },
    });
    const id = created.body.id as number;

    const list = await request(app).get(url()).set(bearer(owner));
    expect(list.status).toBe(200);
    expect(list.body.items.map((o: { name: string }) => o.name)).toEqual([
      "Pusat",
      "Cabang Baru",
    ]);

    const patched = await request(app)
      .patch(url(`/${id}`))
      .set(bearer(owner))
      .send({ name: "Cabang Ubah", address: { street: "Jl. Ubah 2" } });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({
      name: "Cabang Ubah",
      address: { street: "Jl. Ubah 2", latitude: -6.9 },
    });

    expect(
      (
        await request(app)
          .delete(url(`/${id}`))
          .set(bearer(owner))
      ).status,
    ).toBe(200);
    const after = await request(app).get(url()).set(bearer(owner));
    expect(after.body.items).toHaveLength(1);
  });

  it("MANAGER seluruh bisnis boleh menambah cabang", async () => {
    const mgr = await member("mgr@example.com", MerchantRole.MANAGER);
    expect(
      (await request(app).post(url()).set(bearer(mgr)).send(body())).status,
    ).toBe(201);
  });

  it("pengurus platform (ADMIN) boleh tanpa MerchantMember", async () => {
    await seedUser({ email: "admin-cabang@example.com", role: Role.ADMIN });
    const admin = await tokenOf("admin-cabang@example.com");
    expect(
      (await request(app).post(url()).set(bearer(admin)).send(body())).status,
    ).toBe(201);
  });

  it("cabang aktif terakhir tidak boleh dihapus atau dinonaktifkan (409)", async () => {
    const owner = await member("pemilik2@example.com", MerchantRole.OWNER);
    expect(
      (
        await request(app)
          .delete(url(`/${firstOutlet}`))
          .set(bearer(owner))
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .patch(url(`/${firstOutlet}`))
          .set(bearer(owner))
          .send({ isActive: false })
      ).status,
    ).toBe(409);
  });

  it("menghapus cabang ikut mencabut anggota yang dibatasi ke cabang itu", async () => {
    const owner = await member("pemilik3@example.com", MerchantRole.OWNER);
    const extra = await request(app)
      .post(url())
      .set(bearer(owner))
      .send(body());
    const id = extra.body.id as number;
    await member("staf-cabang@example.com", MerchantRole.STAFF, id);

    await request(app)
      .delete(url(`/${id}`))
      .set(bearer(owner));
    expect(await prisma.merchantMember.count({ where: { outletId: id } })).toBe(
      0,
    );
  });

  it("cabang merchant lain tidak bisa diubah (404) dan wilayah palsu ditolak (404)", async () => {
    const owner = await member("pemilik4@example.com", MerchantRole.OWNER);
    const other = await prisma.merchant.create({
      data: {
        slug: `lain-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Lain" }] },
        outlets: { create: [{ name: "Lain Pusat" }] },
      },
      include: { outlets: true },
    });
    expect(
      (
        await request(app)
          .patch(url(`/${other.outlets[0].id}`))
          .set(bearer(owner))
          .send({ name: "x" })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(url())
          .set(bearer(owner))
          .send(
            body({
              address: {
                street: "x",
                subdistrictId: 2_000_000_000,
                latitude: 1,
                longitude: 1,
              },
            }),
          )
      ).status,
    ).toBe(404);
  });

  it("body tidak valid -> 400", async () => {
    const owner = await member("pemilik5@example.com", MerchantRole.OWNER);
    expect(
      (
        await request(app)
          .post(url())
          .set(bearer(owner))
          .send({ name: "", address: {} })
      ).status,
    ).toBe(400);
  });

  describe("batas outlet dari paket", () => {
    const add = (token: string, name = "Cabang") =>
      request(app).post(url()).set(bearer(token)).send(body({ name }));

    it("FREE (1 outlet): outlet kedua ditolak 403 dengan kode yang bisa dipakai UI", async () => {
      await subscribe("FREE");
      const owner = await member("o1@example.com", MerchantRole.OWNER);
      const res = await add(owner);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("merchant.outletLimitReached");
      expect(
        await prisma.outlet.count({ where: { merchantId: merchant.id } }),
      ).toBe(1);
    });

    it("PRO (5 outlet): sampai batas boleh, berikutnya ditolak", async () => {
      const owner = await member("o2@example.com", MerchantRole.OWNER);
      for (let i = 2; i <= 5; i++) {
        expect((await add(owner, `Cabang ${i}`)).status).toBe(201);
      }
      expect((await add(owner, "Cabang 6")).status).toBe(403);
    });

    it("limits_override pada langganan menimpa batas paket", async () => {
      await subscribe("FREE", { outlets: 2 });
      const owner = await member("o3@example.com", MerchantRole.OWNER);
      expect((await add(owner, "Kedua")).status).toBe(201);
      expect((await add(owner, "Ketiga")).status).toBe(403);
    });

    it("kunci outlets tidak ada di paket = tak terbatas", async () => {
      await prisma.plan.update({
        where: { code: "PRO" },
        data: { limits: {} },
      });
      const owner = await member("o4@example.com", MerchantRole.OWNER);
      for (let i = 2; i <= 8; i++) {
        expect((await add(owner, `Cabang ${i}`)).status).toBe(201);
      }
    });

    it("outlet nonaktif tetap dihitung; menghapus outlet membebaskan slot", async () => {
      await prisma.plan.update({
        where: { code: "PRO" },
        data: { limits: { outlets: 2 } },
      });
      const owner = await member("o5@example.com", MerchantRole.OWNER);
      const second = await add(owner, "Kedua");
      expect(second.status).toBe(201);

      await request(app)
        .patch(url(`/${second.body.id}`))
        .set(bearer(owner))
        .send({ isActive: false });
      expect((await add(owner, "Ketiga")).status).toBe(403);

      await request(app)
        .delete(url(`/${second.body.id}`))
        .set(bearer(owner));
      expect((await add(owner, "Ketiga")).status).toBe(201);
    });

    it("tanpa langganan berjalan memakai batas paket FREE", async () => {
      await prisma.subscription.deleteMany({
        where: { merchantId: merchant.id },
      });
      const owner = await member("o6@example.com", MerchantRole.OWNER);
      expect((await add(owner)).status).toBe(403);
    });

    it("langganan yang sudah dibatalkan tidak dipakai", async () => {
      await prisma.subscription.updateMany({
        where: { merchantId: merchant.id },
        data: { status: "CANCELED" },
      });
      const free = await prisma.plan.findUniqueOrThrow({
        where: { code: "FREE" },
      });
      await prisma.subscription.create({
        data: { merchantId: merchant.id, planId: free.id },
      });
      const owner = await member("o7@example.com", MerchantRole.OWNER);
      expect((await add(owner)).status).toBe(403);
    });

    it("dua permintaan bersamaan tidak melewati batas", async () => {
      await prisma.plan.update({
        where: { code: "PRO" },
        data: { limits: { outlets: 2 } },
      });
      const owner = await member("o8@example.com", MerchantRole.OWNER);
      const results = await Promise.all([
        add(owner, "A"),
        add(owner, "B"),
        add(owner, "C"),
      ]);
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(
        await prisma.outlet.count({ where: { merchantId: merchant.id } }),
      ).toBe(2);
    });
  });
});
