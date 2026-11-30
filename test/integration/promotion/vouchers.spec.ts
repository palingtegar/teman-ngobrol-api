import request from "supertest";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import { API, bearer, installMailSpy, loginFull, seedUser } from "../helpers";

// Voucher = master CRUD kode promo untuk pembelian pertama plan berbayar.
// Semua rute khusus ADMIN dan SUPERADMIN. Pemakaian (redemption) menyusul bersama modul pembayaran.
describe("Voucher (master data)", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };
  const asAdmin = async () => bearer(await tokenOf("admin@example.com"));

  const make = async (body: Record<string, unknown> = {}) =>
    request(app)
      .post(`${API}/vouchers`)
      .set(await asAdmin())
      .send({
        code: "HEMAT20",
        type: "PERCENT",
        value: 20,
        translations: [{ locale: "id", name: "Hemat 20 persen" }],
        ...body,
      });

  beforeEach(async () => {
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "super@example.com", role: Role.SUPERADMIN });
    await seedUser({ email: "biasa@example.com" });
  });

  it("tanpa token 401, USER 403", async () => {
    expect((await request(app).get(`${API}/vouchers`)).status).toBe(401);
    const user = bearer(await tokenOf("biasa@example.com"));
    expect((await request(app).get(`${API}/vouchers`).set(user)).status).toBe(
      403,
    );
    expect(
      (await request(app).post(`${API}/vouchers`).set(user).send({})).status,
    ).toBe(403);
  });

  it("membuat voucher: bawaan target PLAN, batas per akun 1, used_count 0", async () => {
    const res = await make();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      code: "HEMAT20",
      target: "PLAN",
      type: "PERCENT",
      value: 20,
      usedCount: 0,
      perUserLimit: 1,
      stackWithDiscount: true,
      isActive: true,
      state: "RUNNING",
      name: "Hemat 20 persen",
    });
  });

  it("kode huruf kecil disimpan huruf besar; pencarian kode tanpa peka huruf", async () => {
    const res = await make({ code: "promo-baru" });
    expect(res.status).toBe(201);
    expect(res.body.code).toBe("PROMO-BARU");
    const found = await request(app)
      .get(`${API}/vouchers/code/promo-baru`)
      .set(await asAdmin());
    expect(found.status).toBe(200);
    expect(found.body.id).toBe(res.body.id);
  });

  it("kode tidak valid 400; kode kembar 409, termasuk yang sudah dihapus", async () => {
    expect((await make({ code: "A!" })).status).toBe(400);
    expect((await make()).status).toBe(201);
    expect((await make({ code: "hemat20" })).status).toBe(409);
    const first = await prisma.voucher.findUniqueOrThrow({
      where: { code: "HEMAT20" },
    });
    const del = await request(app)
      .delete(`${API}/vouchers/${first.id}`)
      .set(await asAdmin());
    expect(del.status).toBe(200);
    expect((await make()).status).toBe(409);
  });

  it("nilai mengikuti jenis: PERCENT 1-100, FIXED rupiah", async () => {
    expect((await make({ code: "P0", value: 0 })).status).toBe(400);
    expect((await make({ code: "P101", value: 101 })).status).toBe(400);
    const fixed = await make({ code: "POTONG50", type: "FIXED", value: 50000 });
    expect(fixed.status).toBe(201);
    expect(fixed.body).toMatchObject({ type: "FIXED", value: 50000 });
  });

  it("jadwal: akhir sebelum mulai 400; belum mulai SCHEDULED, lewat ENDED", async () => {
    const now = Date.now();
    const iso = (d: number) => new Date(now + d * 86400000).toISOString();
    expect(
      (await make({ code: "BAD", startsAt: iso(2), endsAt: iso(1) })).status,
    ).toBe(400);
    const soon = await make({ code: "NANTI", startsAt: iso(1) });
    expect(soon.body.state).toBe("SCHEDULED");
    const past = await make({
      code: "LAMA",
      startsAt: iso(-3),
      endsAt: iso(-1),
    });
    expect(past.body.state).toBe("ENDED");
  });

  it("terjemahan id wajib; field asing ditolak", async () => {
    expect(
      (await make({ code: "EN", translations: [{ locale: "en", name: "x" }] }))
        .status,
    ).toBe(400);
    expect((await make({ code: "ASING", perMerchantLimit: 1 })).status).toBe(
      400,
    );
  });

  it("target tidak bisa diubah lewat PATCH", async () => {
    const v = await make();
    const res = await request(app)
      .patch(`${API}/vouchers/${v.body.id}`)
      .set(await asAdmin())
      .send({ target: "PLAN" });
    expect(res.status).toBe(400);
  });

  it("mengubah voucher: nilai, batas per akun, terjemahan; kode tetap", async () => {
    const v = await make();
    const res = await request(app)
      .patch(`${API}/vouchers/${v.body.id}`)
      .set(await asAdmin())
      .send({
        value: 30,
        perUserLimit: 3,
        minSubtotal: 100000,
        maxAmount: 50000,
        stackWithDiscount: false,
        translations: [
          { locale: "id", name: "Hemat 30 persen" },
          { locale: "en", name: "Save 30 percent" },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      code: "HEMAT20",
      value: 30,
      perUserLimit: 3,
      minSubtotal: 100000,
      maxAmount: 50000,
      stackWithDiscount: false,
      name: "Hemat 30 persen",
    });
    expect(res.body.translations).toHaveLength(2);
  });

  it("catatan syarat (terms) per bahasa: disimpan, diubah, maksimal 1000 karakter", async () => {
    const v = await make({
      translations: [
        { locale: "id", name: "Hemat", terms: "Khusus peserta event" },
        { locale: "en", name: "Save", terms: "Event attendees only" },
      ],
    });
    expect(v.status).toBe(201);
    expect(v.body.terms).toBe("Khusus peserta event");
    expect(
      v.body.translations.find((x: { locale: string }) => x.locale === "en")
        .terms,
    ).toBe("Event attendees only");

    const cleared = await request(app)
      .patch(`${API}/vouchers/${v.body.id}`)
      .set(await asAdmin())
      .send({ translations: [{ locale: "id", name: "Hemat", terms: null }] });
    expect(cleared.status).toBe(200);
    expect(cleared.body.terms).toBeNull();

    const tooLong = await make({
      code: "PANJANG",
      translations: [{ locale: "id", name: "x", terms: "a".repeat(1001) }],
    });
    expect(tooLong.status).toBe(400);
  });

  it("usage_limit tidak boleh di bawah used_count", async () => {
    const v = await make({ usageLimit: 10 });
    await prisma.voucher.update({
      where: { id: v.body.id },
      data: { usedCount: 4 },
    });
    const bad = await request(app)
      .patch(`${API}/vouchers/${v.body.id}`)
      .set(await asAdmin())
      .send({ usageLimit: 3 });
    expect(bad.status).toBe(400);
    const ok = await request(app)
      .patch(`${API}/vouchers/${v.body.id}`)
      .set(await asAdmin())
      .send({ usageLimit: 4 });
    expect(ok.status).toBe(200);
    expect(ok.body.usageLimit).toBe(4);
  });

  it("daftar: cari, filter jenis dan target, status, hapus lunak", async () => {
    await make({ code: "AAA10" });
    await make({ code: "BBB20", type: "FIXED", value: 10000 });
    const off = await make({ code: "CCC30", isActive: false });
    const list = async (q: string) =>
      (
        await request(app)
          .get(`${API}/vouchers?${q}`)
          .set(await asAdmin())
      ).body;
    expect((await list("")).total ?? (await list("")).meta?.total).toBe(3);
    const byCode = await list("search=bbb");
    expect(byCode.data.map((x: { code: string }) => x.code)).toEqual(["BBB20"]);
    const fixed = await list("type=FIXED");
    expect(fixed.data).toHaveLength(1);
    expect((await list("target=PLAN")).data).toHaveLength(3);
    expect((await list("isActive=false")).data[0].code).toBe("CCC30");
    expect((await list("state=INACTIVE")).data).toHaveLength(1);

    await request(app)
      .delete(`${API}/vouchers/${off.body.id}`)
      .set(await asAdmin());
    expect((await list("")).data).toHaveLength(2);
    expect((await list("deleted=only")).data[0].code).toBe("CCC30");
  });

  it("tidak ditemukan 404 (id dan kode)", async () => {
    const h = await asAdmin();
    expect(
      (await request(app).get(`${API}/vouchers/999999`).set(h)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`${API}/vouchers/code/TIDAKADA`).set(h)).status,
    ).toBe(404);
    expect(
      (await request(app).delete(`${API}/vouchers/999999`).set(h)).status,
    ).toBe(404);
  });
});
