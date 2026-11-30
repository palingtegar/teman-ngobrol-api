import request from "supertest";
import App from "../../../src/app";
import { MerchantRole, Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedLimitDefs,
  seedUser,
} from "../helpers";

// Billing merchant di konsol: GET /merchants/mine/:slug/billing (langganan + pemakaian kuota)
// dan riwayat tagihan lewat GET /checkout/mine?merchant=<slug>.
// Izin: OWNER seluruh bisnis dan pengurus platform; MANAGER, STAFF, dan orang luar ditolak.
describe("Billing merchant (konsol)", () => {
  const { app } = new App();
  installMailSpy();

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  let merchant: { id: number; slug: string };

  const member = async (email: string, role: MerchantRole) => {
    const u = await seedUser({ email });
    await prisma.merchantMember.create({
      data: { userId: u.id, merchantId: merchant.id, role },
    });
    return u;
  };

  const url = () => `${API}/merchants/mine/${merchant.slug}/billing`;

  beforeEach(async () => {
    await seedLimitDefs();
    const m = await prisma.merchant.create({
      data: {
        slug: `bill-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Bill" }] },
        outlets: { create: [{ name: "Pusat" }, { name: "Cabang 2" }] },
      },
    });
    merchant = m;
    const plan = await prisma.plan.create({
      data: {
        code: "PRO",
        name: "Pro",
        rank: 2,
        limits: { outlets: 5, staff: 3, merchants_per_user: 1 },
      },
    });
    await prisma.subscription.create({
      data: {
        merchantId: m.id,
        planId: plan.id,
        intervalMonths: 3,
        priceAmount: 309600,
        currentPeriodStart: new Date("2026-11-01T00:00:00Z"),
        currentPeriodEnd: new Date("2027-02-01T00:00:00Z"),
      },
    });
  });

  it("tanpa token 401; orang luar 403; merchant tak ada 404", async () => {
    expect((await request(app).get(url())).status).toBe(401);
    await seedUser({ email: "luar@example.com" });
    expect(
      (
        await request(app)
          .get(url())
          .set(await as("luar@example.com"))
      ).status,
    ).toBe(403);
    await member("owner@example.com", MerchantRole.OWNER);
    const missing = await request(app)
      .get(`${API}/merchants/mine/tidak-ada/billing`)
      .set(await as("owner@example.com"));
    expect(missing.status).toBe(404);
  });

  it("MANAGER dan STAFF tidak melihat tagihan (403)", async () => {
    await member("mgr@example.com", MerchantRole.MANAGER);
    await member("staf@example.com", MerchantRole.STAFF);
    expect(
      (
        await request(app)
          .get(url())
          .set(await as("mgr@example.com"))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(url())
          .set(await as("staf@example.com"))
      ).status,
    ).toBe(403);
  });

  it("OWNER: langganan berjalan, sisa hari, dan pemakaian kuota (outlet terhitung, kuota akun tidak ikut)", async () => {
    await member("owner@example.com", MerchantRole.OWNER);
    const res = await request(app)
      .get(url())
      .set(await as("owner@example.com"));
    expect(res.status).toBe(200);
    expect(res.body.merchant).toEqual({
      slug: merchant.slug,
      name: "Toko Bill",
    });
    expect(res.body.subscription).toMatchObject({
      status: "ACTIVE",
      plan: { code: "PRO", name: "Pro" },
      intervalMonths: 3,
      priceAmount: 309600,
    });
    expect(res.body.subscription.currentPeriodEnd).toBe(
      "2027-02-01T00:00:00.000Z",
    );
    expect(typeof res.body.subscription.daysLeft).toBe("number");

    const byKey = Object.fromEntries(
      res.body.usage.map((u: { key: string }) => [u.key, u]),
    );
    expect(byKey.outlets).toMatchObject({ limit: 5, used: 2 });
    expect(byKey.staff).toMatchObject({ limit: 3, used: null });
    // Kuota tanpa batas di paket: limit null. Kuota level akun tidak ditampilkan.
    expect(byKey.programs).toMatchObject({ limit: null });
    expect(byKey.merchants_per_user).toBeUndefined();
  });

  it("ringkasan pembayaran: total, jumlah, dan waktu pembayaran terakhir dari Order lunas merchant ini", async () => {
    const owner = await member("owner@example.com", MerchantRole.OWNER);
    const mk = (
      no: string,
      total: number,
      status: "PAID" | "PENDING",
      paidAt: Date | null,
    ) =>
      prisma.order.create({
        data: {
          publicId: crypto.randomUUID(),
          orderNo: no,
          orderType: "SUBSCRIPTION",
          billingReason: "INITIAL",
          status,
          subtotal: total,
          total,
          dueAt: new Date(Date.now() + 3_600_000),
          paidAt,
          merchantId: merchant.id,
          createdByUserId: owner.id,
        },
      });
    const last = new Date("2026-11-20T00:00:00Z");
    await mk(
      "ORD-2026-910001",
      100000,
      "PAID",
      new Date("2026-11-01T00:00:00Z"),
    );
    await mk("ORD-2026-910002", 50000, "PAID", last);
    await mk("ORD-2026-910003", 999999, "PENDING", null);
    const res = await request(app)
      .get(url())
      .set(await as("owner@example.com"));
    expect(res.body.payments).toEqual({
      paidTotal: 150000,
      paidCount: 2,
      lastPaidAt: last.toISOString(),
    });
    expect(
      res.body.fallbackPlan === null ||
        typeof res.body.fallbackPlan.code === "string",
    ).toBe(true);
  });

  it("limits_override langganan menimpa batas paket", async () => {
    await member("owner@example.com", MerchantRole.OWNER);
    await prisma.subscription.updateMany({
      where: { merchantId: merchant.id },
      data: { limitsOverride: { outlets: 9 } },
    });
    const res = await request(app)
      .get(url())
      .set(await as("owner@example.com"));
    expect(
      res.body.usage.find((u: { key: string }) => u.key === "outlets").limit,
    ).toBe(9);
  });

  it("pengurus platform boleh melihat; tanpa langganan berjalan: subscription null", async () => {
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await prisma.subscription.deleteMany({
      where: { merchantId: merchant.id },
    });
    const res = await request(app)
      .get(url())
      .set(await as("admin@example.com"));
    expect(res.status).toBe(200);
    expect(res.body.subscription).toBeNull();
    expect(
      res.body.usage.find((u: { key: string }) => u.key === "outlets").limit,
    ).toBeNull();
  });

  it("riwayat tagihan: GET /checkout/mine?merchant= hanya memuat pesanan merchant itu", async () => {
    const owner = await member("owner@example.com", MerchantRole.OWNER);
    const other = await prisma.merchant.create({
      data: {
        slug: `lain-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Lain" }] },
      },
    });
    await prisma.merchantMember.create({
      data: {
        userId: owner.id,
        merchantId: other.id,
        role: MerchantRole.OWNER,
      },
    });
    const mk = (merchantId: number, no: string) =>
      prisma.order.create({
        data: {
          publicId: crypto.randomUUID(),
          orderNo: no,
          orderType: "SUBSCRIPTION",
          billingReason: "INITIAL",
          status: "PAID",
          subtotal: 100,
          total: 100,
          dueAt: new Date(Date.now() + 3_600_000),
          paidAt: new Date(),
          merchantId,
          createdByUserId: owner.id,
        },
      });
    await mk(merchant.id, "ORD-2026-900001");
    await mk(other.id, "ORD-2026-900002");
    const auth = await as("owner@example.com");
    const scoped = await request(app)
      .get(`${API}/checkout/mine`)
      .query({ merchant: merchant.slug })
      .set(auth);
    expect(scoped.status).toBe(200);
    expect(scoped.body.data.map((o: { orderNo: string }) => o.orderNo)).toEqual(
      ["ORD-2026-900001"],
    );
    const all = await request(app).get(`${API}/checkout/mine`).set(auth);
    expect(all.body.data).toHaveLength(2);
  });
});
