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

// Klaim plan yang sudah dibayar saat Buat merchant: POST /merchants dengan
// orderPublicId dan GET /checkout/claimable.
describe("Klaim plan saat Buat merchant", () => {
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

  const mkPlan = () =>
    prisma.plan.create({
      data: {
        code: "STARTER",
        name: "Starter",
        rank: 1,
        limits: { merchants_per_user: 2 },
      },
    });

  const paidInvoice = async (
    userId: number | null,
    over: Partial<Parameters<typeof seedOrder>[0]> = {},
  ) => {
    const plan = await mkPlan().catch(() =>
      prisma.plan.findUniqueOrThrow({ where: { code: "STARTER" } }),
    );
    return seedOrder({ userId, planId: plan.id, ...over });
  };

  const claim = async (email: string, orderPublicId: string, over = {}) =>
    request(app)
      .post(`${API}/merchants`)
      .set(bearer(await tokenOf(email)))
      .send(body({ orderPublicId, ...over }));

  it("daftar klaim: hanya INITIAL lunas milik sendiri yang belum dipakai", async () => {
    const a = await seedUser({ email: "a@example.com" });
    const b = await seedUser({ email: "b@example.com" });
    const mine = await paidInvoice(a.id);
    await paidInvoice(b.id);
    await paidInvoice(a.id, { status: "PENDING", paidAt: null });
    const m = await prisma.merchant.create({ data: { slug: "toko-lama" } });
    await paidInvoice(null, { billingReason: "RENEWAL", merchantId: m.id });
    const res = await request(app)
      .get(`${API}/checkout/claimable`)
      .set(bearer(await tokenOf("a@example.com")));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      publicId: mine.publicId,
      plan: { code: "STARTER" },
      intervalMonths: 12,
      status: "PAID",
    });
    // Rincian untuk langkah Tinjau: harga, perkiraan periode 12 bulan sejak klaim, benefit.
    const row = res.body[0];
    expect(typeof row.subtotal).toBe("number");
    expect(row.periodIfClaimedNow.end).not.toBeNull();
    const months =
      (new Date(row.periodIfClaimedNow.end).getTime() -
        new Date(row.periodIfClaimedNow.start).getTime()) /
      (1000 * 60 * 60 * 24 * 30);
    expect(Math.round(months)).toBe(12);
    expect(Array.isArray(row.benefits)).toBe(true);
  });

  it("klaim: langganan dari Invoice, periode mulai saat klaim, Invoice ditandai", async () => {
    const a = await seedUser({ email: "a@example.com" });
    const inv = await paidInvoice(a.id);
    const before = Date.now();
    const res = await claim("a@example.com", inv.publicId);
    expect(res.status).toBe(201);

    const m = await prisma.merchant.findUniqueOrThrow({
      where: { slug: "kopi-senja-dan-teman" },
      include: { subscriptions: { include: { plan: true } } },
    });
    const sub = m.subscriptions[0];
    expect(sub).toMatchObject({
      intervalMonths: 12,
      priceAmount: 800000,
      status: "ACTIVE",
    });
    expect(sub.plan.code).toBe("STARTER");
    expect(sub.currentPeriodStart.getTime()).toBeGreaterThanOrEqual(before);
    expect(sub.currentPeriodEnd!.getUTCFullYear()).toBe(
      sub.currentPeriodStart.getUTCFullYear() + 1,
    );

    const after = await prisma.order.findUniqueOrThrow({
      where: { id: inv.id },
      include: { items: true },
    });
    expect(after.merchantId).toBe(m.id);
    expect(after.items[0].subscriptionId).toBe(sub.id);
    expect(after.items[0].periodStart!.getTime()).toBe(
      sub.currentPeriodStart.getTime(),
    );
    expect(
      await prisma.orderEvent.count({
        where: { orderId: inv.id, eventType: "CLAIMED" },
      }),
    ).toBe(1);
    expect(after.paidAt).toEqual(inv.paidAt);
    // Tidak muncul lagi di daftar klaim.
    const list = await request(app)
      .get(`${API}/checkout/claimable`)
      .set(bearer(await tokenOf("a@example.com")));
    expect(list.body).toHaveLength(0);
  });

  it("Invoice yang sama tidak bisa dipakai dua kali (409), merchant kedua tidak terbentuk", async () => {
    const a = await seedUser({ email: "a@example.com" });
    const inv = await paidInvoice(a.id);
    expect((await claim("a@example.com", inv.publicId)).status).toBe(201);
    const again = await claim("a@example.com", inv.publicId, {
      name: "Kedua",
    });
    expect(again.status).toBe(409);
    expect(await prisma.merchant.count()).toBe(1);
  });

  it("milik akun lain 403, tidak ada 404, belum lunas 409", async () => {
    const a = await seedUser({ email: "a@example.com" });
    await seedUser({ email: "b@example.com" });
    const inv = await paidInvoice(a.id);
    expect((await claim("b@example.com", inv.publicId)).status).toBe(403);
    expect(
      (await claim("b@example.com", "00000000-0000-4000-8000-000000000000"))
        .status,
    ).toBe(404);
    const open = await paidInvoice(a.id, { status: "PENDING", paidAt: null });
    expect((await claim("a@example.com", open.publicId)).status).toBe(409);
    expect(await prisma.merchant.count()).toBe(0);
  });

  it("batas merchants_per_user mengikuti plan Invoice", async () => {
    const a = await seedUser({ email: "a@example.com" });
    const one = await paidInvoice(a.id);
    const two = await paidInvoice(a.id);
    const three = await paidInvoice(a.id);
    expect((await claim("a@example.com", one.publicId)).status).toBe(201);
    expect(
      (await claim("a@example.com", two.publicId, { name: "Dua" })).status,
    ).toBe(201);
    const over = await claim("a@example.com", three.publicId, {
      name: "Tiga",
    });
    expect(over.status).toBe(403);
    // Invoice yang ditolak tetap bisa dipakai nanti.
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: three.id } }))
        .merchantId,
    ).toBeNull();
  });

  it("klaim Invoice FREE: langganan FREE tanpa batas akhir, Invoice ditandai", async () => {
    await seedUser({ email: "a@example.com" });
    const token = bearer(await tokenOf("a@example.com"));
    const bought = await request(app).post(`${API}/checkout`).set(token).send({
      planCode: "FREE",
      intervalMonths: 1,
      buyerName: "Calon Pemilik",
      buyerEmail: "a@example.com",
      buyerPhone: "081234567890",
    });
    expect(bought.body.status).toBe("PAID");
    const res = await claim("a@example.com", bought.body.publicId);
    expect(res.status).toBe(201);
    const m = await prisma.merchant.findUniqueOrThrow({
      where: { slug: "kopi-senja-dan-teman" },
      include: { subscriptions: { include: { plan: true } } },
    });
    expect(m.subscriptions[0]).toMatchObject({
      intervalMonths: 0,
      priceAmount: 0,
      currentPeriodEnd: null,
    });
    expect(m.subscriptions[0].plan.code).toBe("FREE");
    const inv = await prisma.order.findUniqueOrThrow({
      where: { publicId: bought.body.publicId },
      include: { items: true },
    });
    expect(inv.merchantId).toBe(m.id);
    expect(inv.items[0].periodEnd).toBeNull();
  });
});
