import request from "supertest";
import App from "../../../src/app";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedOrder,
  seedUser,
} from "../helpers";

// Jatah merchant dari plan gratis (harga setelah diskon plan Rp 0) per akun = kuota
// `merchants_per_user` plan, dihitung selamanya. Dijaga di checkout (Order baru) dan saat
// klaim (Buat merchant). Kuota kosong = tak terbatas.
describe("Plan gratis satu kali per akun", () => {
  const { app } = new App();
  installMailSpy();

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  let freePlanId: number;
  let paidPlanId: number;

  beforeEach(async () => {
    await seedUser({ email: "a@example.com" });
    await seedUser({ email: "b@example.com" });
    // Starter berharga tapi gratis lewat diskon plan 100% (seperti data sungguhan).
    const gratis = await prisma.discount.create({
      data: {
        type: "PERCENT",
        value: 100,
        translations: { create: { locale: "id", name: "Gratis" } },
      },
    });
    freePlanId = (
      await prisma.plan.create({
        data: {
          code: "STARTER",
          name: "Starter",
          rank: 1,
          limits: { merchants_per_user: 1 },
          prices: {
            create: [
              { intervalMonths: 1, amount: 49000, discountId: gratis.id },
            ],
          },
        },
      })
    ).id;
    paidPlanId = (
      await prisma.plan.create({
        data: {
          code: "PRO",
          name: "Pro",
          rank: 2,
          limits: {},
          prices: { create: [{ intervalMonths: 1, amount: 100000 }] },
        },
      })
    ).id;
  });

  const userId = async (email: string) =>
    (await prisma.user.findUniqueOrThrow({ where: { email } })).id;

  /** Order gratis (lineTotal 0) yang sudah dibayar. */
  const freeOrder = async (email: string) =>
    seedOrder({
      userId: await userId(email),
      planId: freePlanId,
      intervalMonths: 1,
      subtotal: 100000,
      total: 0,
    });

  const claim = async (email: string, orderPublicId: string, name: string) =>
    request(app)
      .post(`${API}/merchants`)
      .set(await as(email))
      .send({
        name,
        country: "id",
        orderPublicId,
        outlet: { name: "Cabang Utama" },
      });

  it("klaim plan gratis kedua ditolak, juga setelah merchant pertama dihapus", async () => {
    const first = await freeOrder("a@example.com");
    const ok = await claim("a@example.com", first.publicId, "Toko Satu");
    expect(ok.status).toBe(201);

    const second = await freeOrder("a@example.com");
    const denied = await claim("a@example.com", second.publicId, "Toko Dua");
    expect(denied.status).toBe(409);
    expect(denied.body.code ?? denied.body.message).toBeDefined();
    expect(JSON.stringify(denied.body)).toContain("freePlanUsed");

    // Hapus lalu buat lagi tidak membuka jatah.
    await prisma.merchant.update({
      where: { slug: ok.body.slug },
      data: { deletedAt: new Date() },
    });
    const again = await claim("a@example.com", second.publicId, "Toko Tiga");
    expect(again.status).toBe(409);
  });

  it("plan berbayar dan voucher 100% tidak memakai jatah plan gratis", async () => {
    const free = await freeOrder("a@example.com");
    expect((await claim("a@example.com", free.publicId, "Gratis")).status).toBe(
      201,
    );
    const paid = await seedOrder({
      userId: await userId("a@example.com"),
      planId: paidPlanId,
      intervalMonths: 1,
    });
    expect((await claim("a@example.com", paid.publicId, "Bayar")).status).toBe(
      201,
    );
    // Pro dengan voucher 100%: total 0 tetapi harga plan tidak 0.
    const voucher = await seedOrder({
      userId: await userId("a@example.com"),
      planId: paidPlanId,
      intervalMonths: 1,
      subtotal: 100000,
      voucherAmount: 100000,
      total: 0,
    });
    expect(
      (await claim("a@example.com", voucher.publicId, "Voucher")).status,
    ).toBe(201);
  });

  it("akun lain tetap dapat jatahnya sendiri", async () => {
    const a = await freeOrder("a@example.com");
    const b = await freeOrder("b@example.com");
    expect((await claim("a@example.com", a.publicId, "A")).status).toBe(201);
    expect((await claim("b@example.com", b.publicId, "B")).status).toBe(201);
  });

  it("checkout plan gratis ditolak setelah jatah terpakai; preview memberi tanda", async () => {
    const free = await freeOrder("a@example.com");
    await claim("a@example.com", free.publicId, "Toko Satu");

    const headers = await as("a@example.com");
    const preview = await request(app)
      .post(`${API}/checkout/preview`)
      .set(headers)
      .send({ planCode: "STARTER", intervalMonths: 1 });
    expect(preview.status).toBe(200);
    expect(preview.body.freePlanUsed).toBe(true);

    const buy = await request(app).post(`${API}/checkout`).set(headers).send({
      planCode: "STARTER",
      intervalMonths: 1,
      buyerName: "Budi Santoso",
      buyerEmail: "budi@example.com",
      buyerPhone: "081234567890",
    });
    expect(buy.status).toBe(409);

    // Akun lain belum memakai jatah: preview bersih.
    const other = await request(app)
      .post(`${API}/checkout/preview`)
      .set(await as("b@example.com"))
      .send({ planCode: "STARTER", intervalMonths: 1 });
    expect(other.body.freePlanUsed).toBe(false);
  });

  const setFreeLimit = (limits: Record<string, number>) =>
    prisma.plan.update({ where: { id: freePlanId }, data: { limits } });

  it("jatah mengikuti kuota merchants_per_user plan: limit 2 = dua merchant gratis", async () => {
    await setFreeLimit({ merchants_per_user: 2 });
    const one = await freeOrder("a@example.com");
    expect((await claim("a@example.com", one.publicId, "Satu")).status).toBe(
      201,
    );
    const two = await freeOrder("a@example.com");
    expect((await claim("a@example.com", two.publicId, "Dua")).status).toBe(
      201,
    );
    const three = await freeOrder("a@example.com");
    const denied = await claim("a@example.com", three.publicId, "Tiga");
    expect(denied.status).toBe(409);
    expect(JSON.stringify(denied.body)).toContain("freePlanUsed");
  });

  it("kuota kosong = merchant gratis tak terbatas", async () => {
    await setFreeLimit({});
    for (const name of ["Satu", "Dua", "Tiga"]) {
      const o = await freeOrder("a@example.com");
      expect((await claim("a@example.com", o.publicId, name)).status).toBe(201);
    }
  });

  it("satu pesanan hanya untuk satu merchant", async () => {
    const o = await freeOrder("a@example.com");
    expect((await claim("a@example.com", o.publicId, "Satu")).status).toBe(201);
    await setFreeLimit({});
    const again = await claim("a@example.com", o.publicId, "Dua");
    expect(again.status).toBe(409);
  });
});
