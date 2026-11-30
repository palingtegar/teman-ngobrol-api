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

// Paket dan harganya. Publik membaca paket yang ditawarkan; ADMIN melihat semua;
// hanya SUPERADMIN yang mengubah. Batas yang diubah langsung berlaku di PlanLimitsService.
describe("Plan", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  const ids: Record<string, number> = {};

  beforeEach(async () => {
    await seedLimitDefs();
    const make = async (
      code: string,
      name: string,
      rank: number,
      limits: object,
      amount: number,
      extra: object = {},
    ) => {
      const p = await prisma.plan.create({
        data: {
          code,
          name,
          rank,
          sortOrder: rank,
          limits,
          prices: { create: [{ intervalMonths: 1, amount }] },
          ...extra,
        },
      });
      ids[code] = p.id;
    };
    await make("FREE", "Free", 0, { outlets: 1, customers: 20, staff: 1 }, 0);
    await make("STARTER", "Starter", 1, { outlets: 3 }, 129000);
    await make("PRO", "Pro", 2, { outlets: 5 }, 199000);
    await make("CUSTOM", "Kustom", 3, {}, 0, { isCustom: true });
    await seedUser({ email: "super@example.com", role: Role.SUPERADMIN });
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "biasa@example.com" });
  });

  const asSuper = async () => bearer(await tokenOf("super@example.com"));
  const asAdmin = async () => bearer(await tokenOf("admin@example.com"));

  describe("publik", () => {
    it("tanpa login: paket aktif non-kustom beserta harga aktif, berurutan", async () => {
      await prisma.planPrice.create({
        data: {
          planId: ids.PRO,
          intervalMonths: 12,
          amount: 1990000,
          isActive: false,
        },
      });
      const res = await request(app).get(`${API}/plans`);
      expect(res.status).toBe(200);
      expect(res.body.map((p: { code: string }) => p.code)).toEqual([
        "FREE",
        "STARTER",
        "PRO",
      ]);
      expect(res.body[1]).toEqual({
        code: "STARTER",
        name: "Starter",
        rank: 1,
        description: "",
        tag: "",
        isFeatured: false,
        limits: {
          merchants_per_user: null,
          outlets: 3,
          customers: null,
          staff: null,
          card_designs: null,
          programs: null,
        },
        prices: [
          {
            intervalMonths: 1,
            amount: 129000,
            isActive: true,
            listAmount: null,
            discount: null,
          },
        ],
      });
      // harga nonaktif dan data internal tidak ikut
      expect(res.body[2].prices).toHaveLength(1);
      expect(res.body[0]).not.toHaveProperty("id");
    });

    it("paket nonaktif tidak ditawarkan", async () => {
      await prisma.plan.update({
        where: { code: "PRO" },
        data: { isActive: false },
      });
      const res = await request(app).get(`${API}/plans`);
      expect(res.body.map((p: { code: string }) => p.code)).toEqual([
        "FREE",
        "STARTER",
      ]);
    });
  });

  describe("akses pengelolaan", () => {
    it("tanpa token 401; USER biasa 403; ADMIN boleh melihat", async () => {
      expect((await request(app).get(`${API}/plans/manage`)).status).toBe(401);
      const biasa = bearer(await tokenOf("biasa@example.com"));
      expect(
        (await request(app).get(`${API}/plans/manage`).set(biasa)).status,
      ).toBe(403);

      const list = await request(app)
        .get(`${API}/plans/manage`)
        .set(await asAdmin());
      expect(list.status).toBe(200);
      // termasuk paket kustom dan jumlah langganan berjalan
      expect(list.body.map((p: { code: string }) => p.code)).toEqual([
        "FREE",
        "STARTER",
        "PRO",
        "CUSTOM",
      ]);
      expect(list.body[0]).toMatchObject({
        isCustom: false,
        activeSubscriptions: 0,
      });
      expect(list.body[3]).toMatchObject({ isCustom: true });
    });

    it("ADMIN tidak boleh mengubah (403); SUPERADMIN boleh", async () => {
      const body = { name: "Baru" };
      expect(
        (
          await request(app)
            .patch(`${API}/plans/manage/${ids.PRO}`)
            .set(await asAdmin())
            .send(body)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`${API}/plans/manage/${ids.PRO}/prices`)
            .set(await asAdmin())
            .send({ prices: [] })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`${API}/plans/manage/${ids.PRO}`)
            .set(await asSuper())
            .send(body)
        ).status,
      ).toBe(200);
    });

    it("paket tidak ada -> 404; id bukan angka -> 400", async () => {
      const h = await asSuper();
      expect(
        (await request(app).get(`${API}/plans/manage/999999`).set(h)).status,
      ).toBe(404);
      expect(
        (
          await request(app)
            .patch(`${API}/plans/manage/999999`)
            .set(h)
            .send({ name: "x" })
        ).status,
      ).toBe(404);
      expect(
        (await request(app).get(`${API}/plans/manage/abc`).set(h)).status,
      ).toBe(400);
    });
  });

  describe("ubah paket", () => {
    const patch = async (id: number, body: object) =>
      request(app)
        .patch(`${API}/plans/manage/${id}`)
        .set(await asSuper())
        .send(body);

    it("plan cadangan: hanya satu (yang lama dilepas otomatis); harus aktif dan standar; yang cadangan tidak bisa dinonaktifkan", async () => {
      const a = await patch(ids.STARTER, { isFallback: true });
      expect(a.status).toBe(200);
      expect(a.body.isFallback).toBe(true);
      const b = await patch(ids.PRO, { isFallback: true });
      expect(b.body.isFallback).toBe(true);
      expect(
        (await prisma.plan.findUniqueOrThrow({ where: { id: ids.STARTER } }))
          .isFallback,
      ).toBe(false);
      // Plan kustom bukan cadangan.
      const custom = await patch(ids.CUSTOM, { isFallback: true });
      expect(custom.status).toBe(400);
      expect(custom.body.code).toBe("plan.fallbackInvalid");
      // Yang sedang cadangan tidak boleh dinonaktifkan.
      const off = await patch(ids.PRO, { isActive: false });
      expect(off.status).toBe(409);
      expect(off.body.code).toBe("plan.fallbackRequired");
      // Melepas tanpa pengganti diperbolehkan.
      const un = await patch(ids.PRO, { isFallback: false });
      expect(un.body.isFallback).toBe(false);
    });

    it("ubah nama, urutan, dan kuota; kode dan rank tetap", async () => {
      const res = await patch(ids.STARTER, {
        name: "Starter Plus",
        sortOrder: 9,
        limits: { outlets: 4, customers: 500 },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        code: "STARTER",
        rank: 1,
        name: "Starter Plus",
        sortOrder: 9,
        limits: { outlets: 4, customers: 500, staff: null },
      });
    });

    it("limits menggantikan seluruhnya: kunci yang tidak dikirim atau null menjadi tak terbatas", async () => {
      const res = await patch(ids.FREE, {
        limits: { outlets: 2, customers: null },
      });
      expect(res.body.limits).toMatchObject({
        outlets: 2,
        customers: null,
        staff: null,
      });
      const row = await prisma.plan.findUniqueOrThrow({
        where: { code: "FREE" },
      });
      expect(row.limits).toEqual({ outlets: 2 });
    });

    it("kunci kuota tidak dikenal, nilai negatif, atau bukan bilangan bulat -> 400", async () => {
      expect((await patch(ids.FREE, { limits: { outlet: 2 } })).status).toBe(
        400,
      );
      expect((await patch(ids.FREE, { limits: { outlets: -1 } })).status).toBe(
        400,
      );
      expect((await patch(ids.FREE, { limits: { outlets: 1.5 } })).status).toBe(
        400,
      );
      expect(
        (await patch(ids.FREE, { limits: { outlets: "banyak" } })).status,
      ).toBe(400);
      expect((await patch(ids.FREE, { code: "X" })).status).toBe(400);
      expect((await patch(ids.FREE, { rank: 5 })).status).toBe(400);
      const row = await prisma.plan.findUniqueOrThrow({
        where: { code: "FREE" },
      });
      expect(row.limits).toEqual({ outlets: 1, customers: 20, staff: 1 });
    });

    it("FREE tidak boleh dinonaktifkan", async () => {
      const res = await patch(ids.FREE, { isActive: false });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("plan.freeRequired");
    });

    it("paket yang masih dipakai langganan berjalan tidak boleh dinonaktifkan", async () => {
      const owner = await prisma.merchant.create({
        data: {
          slug: "pakai-starter",
          translations: { create: [{ locale: "id", name: "Pakai" }] },
          subscriptions: { create: { planId: ids.STARTER } },
        },
      });
      const res = await patch(ids.STARTER, { isActive: false });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("plan.inUse");

      const list = await request(app)
        .get(`${API}/plans/manage`)
        .set(await asAdmin());
      expect(
        list.body.find((p: { code: string }) => p.code === "STARTER")
          .activeSubscriptions,
      ).toBe(1);

      // langganan yang sudah dibatalkan tidak menghalangi
      await prisma.subscription.updateMany({
        where: { merchantId: owner.id },
        data: { status: "CANCELED" },
      });
      expect((await patch(ids.STARTER, { isActive: false })).status).toBe(200);
    });

    it("paket tanpa langganan boleh dinonaktifkan dan diaktifkan lagi", async () => {
      expect((await patch(ids.PRO, { isActive: false })).body.isActive).toBe(
        false,
      );
      expect((await patch(ids.PRO, { isActive: true })).body.isActive).toBe(
        true,
      );
    });

    it("perubahan batas dari dashboard langsung berlaku untuk merchant", async () => {
      // Merchant berlangganan FREE (outlet 1): outlet kedua ditolak.
      const owner = await seedUser({ email: "pemilik@example.com" });
      const m = await prisma.merchant.create({
        data: {
          slug: "uji-batas",
          translations: { create: [{ locale: "id", name: "Uji" }] },
          outlets: { create: [{ name: "Pusat" }] },
          members: { create: { userId: owner.id, role: "OWNER" } },
          subscriptions: { create: { planId: ids.FREE } },
        },
      });
      const sub = await prisma.subdistrict.create({
        data: {
          code: "9999999999999",
          name: "Kel",
          district: {
            create: {
              code: "99999999",
              name: "Kec",
              city: {
                create: {
                  code: "99999",
                  name: "Kota",
                  type: "KOTA",
                  province: { create: { code: "99", name: "Prov" } },
                },
              },
            },
          },
        },
      });
      const add = async () =>
        request(app)
          .post(`${API}/merchants/mine/${m.slug}/outlets`)
          .set(bearer(await tokenOf("pemilik@example.com")))
          .send({
            name: "Cabang",
            address: {
              street: "Jl. A",
              subdistrictId: sub.id,
              latitude: 1,
              longitude: 1,
            },
          });
      expect((await add()).status).toBe(403);

      expect((await patch(ids.FREE, { limits: { outlets: 2 } })).status).toBe(
        200,
      );
      expect((await add()).status).toBe(201);

      await prisma.outletAddress.deleteMany({});
      await prisma.address.deleteMany({});
      await prisma.subdistrict.deleteMany({ where: { code: "9999999999999" } });
      await prisma.district.deleteMany({ where: { code: "99999999" } });
      await prisma.city.deleteMany({ where: { code: "99999" } });
      await prisma.province.deleteMany({ where: { code: "99" } });
    });
  });

  describe("harga paket", () => {
    const put = async (id: number, body: object) =>
      request(app)
        .patch(`${API}/plans/manage/${id}/prices`)
        .set(await asSuper())
        .send(body);

    it("mengganti seluruh harga: diubah, ditambah, dan yang tidak dikirim dihapus", async () => {
      const res = await put(ids.PRO, {
        prices: [
          { intervalMonths: 1, amount: 209000 },
          { intervalMonths: 12, amount: 1990000, isActive: false },
        ],
      });
      expect(res.status).toBe(200);
      expect(
        res.body.prices.map(
          (p: {
            intervalMonths: number;
            amount: number;
            isActive: boolean;
          }) => ({
            intervalMonths: p.intervalMonths,
            amount: p.amount,
            isActive: p.isActive,
          }),
        ),
      ).toEqual([
        { intervalMonths: 1, amount: 209000, isActive: true },
        { intervalMonths: 12, amount: 1990000, isActive: false },
      ]);

      const again = await put(ids.PRO, {
        prices: [{ intervalMonths: 12, amount: 1990000 }],
      });
      expect(again.body.prices).toHaveLength(1);
      expect(again.body.prices[0]).toMatchObject({
        intervalMonths: 12,
        amount: 1990000,
        isActive: true,
      });
      expect(await prisma.planPrice.count({ where: { planId: ids.PRO } })).toBe(
        1,
      );
    });

    it("harga lain paket lain tidak tersentuh", async () => {
      await put(ids.PRO, { prices: [{ intervalMonths: 1, amount: 1 }] });
      const starter = await prisma.planPrice.findMany({
        where: { planId: ids.STARTER },
      });
      expect(starter).toMatchObject([{ intervalMonths: 1, amount: 129000 }]);
    });

    it("periode kembar, jumlah negatif, periode 0, bentuk salah -> 400", async () => {
      expect(
        (
          await put(ids.PRO, {
            prices: [
              { intervalMonths: 1, amount: 1 },
              { intervalMonths: 1, amount: 2 },
            ],
          })
        ).status,
      ).toBe(400);
      expect(
        (await put(ids.PRO, { prices: [{ intervalMonths: 1, amount: -5 }] }))
          .status,
      ).toBe(400);
      expect(
        (await put(ids.PRO, { prices: [{ intervalMonths: 0, amount: 5 }] }))
          .status,
      ).toBe(400);
      expect(
        (
          await put(ids.PRO, {
            prices: [{ intervalMonths: 1, amount: 5, plan: 1 }],
          })
        ).status,
      ).toBe(400);
      expect((await put(ids.PRO, {})).status).toBe(400);
      expect(await prisma.planPrice.count({ where: { planId: ids.PRO } })).toBe(
        1,
      );
    });

    it("paket tidak ada -> 404", async () => {
      expect((await put(999999, { prices: [] })).status).toBe(404);
    });
  });

  describe("buat paket", () => {
    const create = async (body: object, as = asSuper) =>
      request(app)
        .post(`${API}/plans/manage`)
        .set(await as())
        .send(body);
    const valid = {
      code: "BUSINESS",
      name: "Business",
      rank: 3,
      limits: { outlets: 10, customers: null },
      prices: [
        { intervalMonths: 1, amount: 399000 },
        { intervalMonths: 9, amount: 3200000 },
        { intervalMonths: 24, amount: 8000000 },
      ],
    };

    it("SUPERADMIN membuat paket dengan periode bebas; tayang di publik bila aktif dan bukan kustom", async () => {
      const res = await create(valid);
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        code: "BUSINESS",
        name: "Business",
        rank: 3,
        isActive: true,
        isCustom: false,
      });
      expect(res.body.limits.outlets).toBe(10);
      expect(res.body.limits.customers).toBeNull();
      expect(
        res.body.prices.map(
          (p: { intervalMonths: number }) => p.intervalMonths,
        ),
      ).toEqual([1, 9, 24]);
      // urutan terakhir
      expect(res.body.sortOrder).toBeGreaterThan(
        (await prisma.plan.findUniqueOrThrow({ where: { id: ids.PRO } }))
          .sortOrder,
      );

      const pub = await request(app).get(`${API}/plans`);
      const business = pub.body.find(
        (p: { code: string }) => p.code === "BUSINESS",
      );
      expect(business.prices).toHaveLength(3);
    });

    it("paket kustom tidak tayang di publik", async () => {
      await create({ ...valid, code: "ENTERPRISE", isCustom: true });
      const pub = await request(app).get(`${API}/plans`);
      expect(
        pub.body.some((p: { code: string }) => p.code === "ENTERPRISE"),
      ).toBe(false);
    });

    it("ADMIN 403, tanpa token 401", async () => {
      expect((await create(valid, asAdmin)).status).toBe(403);
      expect(
        (await request(app).post(`${API}/plans/manage`).send(valid)).status,
      ).toBe(401);
    });

    it("kode kembar 409 (termasuk FREE)", async () => {
      expect((await create(valid)).status).toBe(201);
      const again = await create(valid);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("plan.codeTaken");
      expect((await create({ ...valid, code: "FREE" })).status).toBe(409);
    });

    it("kode tidak valid, tanpa harga bulanan, periode kembar, atau di luar 1-120 -> 400", async () => {
      for (const code of ["pro", "1ABC", "A", "HAS SPACE", "X".repeat(33)]) {
        expect((await create({ ...valid, code })).status).toBe(400);
      }
      const noMonthly = await create({
        ...valid,
        prices: [{ intervalMonths: 6, amount: 1 }],
      });
      expect(noMonthly.status).toBe(400);
      expect(noMonthly.body.code).toBe("plan.monthlyRequired");
      expect(
        (
          await create({
            ...valid,
            prices: [
              { intervalMonths: 1, amount: 1 },
              { intervalMonths: 1, amount: 2 },
            ],
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await create({
            ...valid,
            prices: [
              { intervalMonths: 1, amount: 1 },
              { intervalMonths: 121, amount: 2 },
            ],
          })
        ).status,
      ).toBe(400);
      expect(
        (await create({ ...valid, limits: { unknown_key: 1 } })).status,
      ).toBe(400);
    });

    it("kuota dan periode paket baru bisa diubah lewat endpoint ubah yang ada", async () => {
      const made = await create(valid);
      const id = made.body.id as number;
      const patched = await request(app)
        .patch(`${API}/plans/manage/${id}/prices`)
        .set(await asSuper())
        .send({
          prices: [
            { intervalMonths: 1, amount: 399000 },
            { intervalMonths: 24, amount: 7500000 },
          ],
        });
      expect(patched.status).toBe(200);
      expect(
        patched.body.prices.map(
          (p: { intervalMonths: number }) => p.intervalMonths,
        ),
      ).toEqual([1, 24]);
    });
  });

  describe("teks pemasaran homepage", () => {
    const patch = async (body: object) =>
      request(app)
        .patch(`${API}/plans/manage/${ids.PRO}`)
        .set(await asSuper())
        .send(body);
    const publicPro = async (lang?: string) => {
      const req = request(app).get(`${API}/plans`);
      if (lang) req.set("Accept-Language", lang);
      return (await req).body.find((p: { code: string }) => p.code === "PRO");
    };

    it("deskripsi, label, dan unggulan tersimpan dan tayang di publik menurut bahasa", async () => {
      const res = await patch({
        isFeatured: true,
        translations: [
          {
            locale: "id",
            description: "Untuk usaha besar.",
            tag: "Paling hemat",
          },
          {
            locale: "en",
            description: "For big businesses.",
            tag: "Best value",
          },
        ],
      });
      expect(res.status).toBe(200);
      expect(res.body.isFeatured).toBe(true);
      expect(res.body.translations).toHaveLength(2);

      expect(await publicPro()).toMatchObject({
        description: "Untuk usaha besar.",
        tag: "Paling hemat",
        isFeatured: true,
      });
      expect(await publicPro("en")).toMatchObject({
        description: "For big businesses.",
        tag: "Best value",
      });
    });

    it("bahasa yang belum diisi memakai bahasa id; mengganti seluruh teks", async () => {
      await patch({
        translations: [{ locale: "id", description: "Hanya id", tag: "Tag" }],
      });
      expect((await publicPro("en")).description).toBe("Hanya id");
      await patch({ translations: [{ locale: "id", description: "Baru" }] });
      expect(await publicPro()).toMatchObject({ description: "Baru", tag: "" });
    });

    it("bahasa id wajib, bahasa tak dikenal dan teks terlalu panjang 400; ADMIN 403", async () => {
      expect(
        (await patch({ translations: [{ locale: "en", description: "x" }] }))
          .status,
      ).toBe(400);
      expect(
        (await patch({ translations: [{ locale: "xx", description: "x" }] }))
          .status,
      ).toBe(400);
      expect(
        (
          await patch({
            translations: [{ locale: "id", description: "x".repeat(301) }],
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .patch(`${API}/plans/manage/${ids.PRO}`)
            .set(await asAdmin())
            .send({ isFeatured: true })
        ).status,
      ).toBe(403);
    });

    it("paket baru boleh membawa teks pemasaran", async () => {
      const res = await request(app)
        .post(`${API}/plans/manage`)
        .set(await asSuper())
        .send({
          code: "BIZ",
          name: "Biz",
          rank: 5,
          limits: {},
          prices: [{ intervalMonths: 1, amount: 500000 }],
          isFeatured: true,
          translations: [
            { locale: "id", description: "Untuk bisnis.", tag: "Baru" },
          ],
        });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ isFeatured: true });
      const pub = (await request(app).get(`${API}/plans`)).body.find(
        (p: { code: string }) => p.code === "BIZ",
      );
      expect(pub).toMatchObject({ description: "Untuk bisnis.", tag: "Baru" });
    });
  });
});
