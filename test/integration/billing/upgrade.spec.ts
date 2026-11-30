import request from "supertest";
import { container } from "tsyringe";
import App from "../../../src/app";
import { MerchantRole } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import { RenewalService } from "../../../src/modules/billing/renewal.service";
import { API, bearer, installMailSpy, loginFull, seedUser } from "../helpers";

const DAY = 24 * 60 * 60 * 1000;

// Naik plan di tengah periode (Flow 8): opsi dengan biaya prorata, Order UPGRADE_PRORATA, lunas = plan berganti.
describe("Naik plan (prorata)", () => {
  const { app } = new App();
  installMailSpy();

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  let merchant: { id: number; slug: string };
  let subId: number;
  let plans: Record<string, number>;
  let ownerId: number;
  const url = (p = "") =>
    `${API}/merchants/mine/${merchant.slug}/billing/upgrade${p}`;

  /** Periode 1 bulan, tepat setengah berjalan: sisa porsi 0,5. */
  const half = async (data: object = {}) =>
    prisma.subscription.update({
      where: { id: subId },
      data: {
        currentPeriodStart: new Date(Date.now() - 15 * DAY),
        currentPeriodEnd: new Date(Date.now() + 15 * DAY),
        ...data,
      },
    });

  beforeEach(async () => {
    const owner = await seedUser({ email: "owner@example.com" });
    ownerId = owner.id;
    merchant = await prisma.merchant.create({
      data: {
        slug: `up-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Up" }] },
      },
    });
    await prisma.merchantMember.create({
      data: {
        userId: owner.id,
        merchantId: merchant.id,
        role: MerchantRole.OWNER,
      },
    });
    const mk = async (
      code: string,
      rank: number,
      amount: number,
      extra: object = {},
    ) =>
      (
        await prisma.plan.create({
          data: {
            code,
            name: code[0] + code.slice(1).toLowerCase(),
            rank,
            limits: {},
            prices: { create: [{ intervalMonths: 1, amount }] },
            ...extra,
          },
        })
      ).id;
    plans = {
      BASIC: await mk("BASIC", 1, 100000),
      PRO: await mk("PRO", 2, 300000),
      ULTRA: await mk("ULTRA", 3, 500000),
      CUSTOM1: await mk("CUSTOM1", 4, 900000, { isCustom: true }),
    };
    const sub = await prisma.subscription.create({
      data: {
        merchantId: merchant.id,
        planId: plans.BASIC,
        intervalMonths: 1,
        priceAmount: 100000,
      },
    });
    subId = sub.id;
    await half();
  });

  it("opsi: hanya plan lebih tinggi yang dijual (CUSTOM tidak), biaya prorata dibulatkan ke atas", async () => {
    const res = await request(app)
      .get(url())
      .set(await as("owner@example.com"));
    expect(res.status).toBe(200);
    expect(res.body.current).toMatchObject({
      plan: { code: "BASIC" },
      intervalMonths: 1,
      paidPrice: 100000,
    });
    expect(res.body.daysLeft).toBe(15);
    expect(
      res.body.options.map((o: { plan: { code: string } }) => o.plan.code),
    ).toEqual(["PRO", "ULTRA"]);
    // (300000-100000) x 0,5 = 100000 ; (500000-100000) x 0,5 = 200000 (toleransi detik berjalan)
    const [pro, ultra] = res.body.options;
    expect(pro.newPrice).toBe(300000);
    expect(pro.amount).toBeGreaterThanOrEqual(99_900);
    expect(pro.amount).toBeLessThanOrEqual(100_100);
    expect(ultra.amount).toBeGreaterThanOrEqual(199_900);
    expect(ultra.amount).toBeLessThanOrEqual(200_100);
  });

  it("naik plan: Order UPGRADE_PRORATA PENDING bertautan bayar; lunas = plan berganti, periode tetap, harga langganan baru", async () => {
    const token = await as("owner@example.com");
    const before = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    const res = await request(app)
      .post(url())
      .set(token)
      .send({ planCode: "pro" });
    expect(res.status).toBe(201);
    const o = await prisma.order.findUniqueOrThrow({
      where: { publicId: res.body.publicId },
      include: { items: true, payments: true },
    });
    expect(o).toMatchObject({
      billingReason: "UPGRADE_PRORATA",
      status: "PENDING",
      merchantId: merchant.id,
      createdByUserId: ownerId,
    });
    expect(o.total).toBeGreaterThanOrEqual(99_900);
    expect(o.items[0]).toMatchObject({
      planCode: "PRO",
      subscriptionId: subId,
      lineTotal: o.total,
    });
    expect(o.payments).toHaveLength(1); // tautan bayar langsung dibuat

    await request(app)
      .post(`${API}/checkout/${o.publicId}/mock-pay`)
      .set(token)
      .expect(200);
    const after = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    expect(after.planId).toBe(plans.PRO);
    expect(after.status).toBe("ACTIVE");
    expect(after.priceAmount).toBe(300000);
    expect(after.currentPeriodEnd!.getTime()).toBe(
      before.currentPeriodEnd!.getTime(),
    );
    expect(after.currentPeriodStart.getTime()).toBe(
      before.currentPeriodStart.getTime(),
    );
    expect(
      await prisma.orderEvent.count({
        where: { orderId: o.id, eventType: "SUBSCRIPTION_UPGRADED" },
      }),
    ).toBe(1);
    // Setelah naik, opsi tinggal ULTRA dengan harga dasar yang baru.
    const next = await request(app).get(url()).set(token);
    expect(
      next.body.options.map((x: { plan: { code: string } }) => x.plan.code),
    ).toEqual(["ULTRA"]);
  });

  it("memilih plan lain membatalkan Order naik plan terbuka sebelumnya (satu terbuka per langganan)", async () => {
    const token = await as("owner@example.com");
    const a = await request(app)
      .post(url())
      .set(token)
      .send({ planCode: "PRO" });
    const b = await request(app)
      .post(url())
      .set(token)
      .send({ planCode: "ULTRA" });
    expect(b.status).toBe(201);
    const open = await prisma.order.findMany({
      where: { billingReason: "UPGRADE_PRORATA", status: "PENDING" },
    });
    expect(open.map((o) => o.publicId)).toEqual([b.body.publicId]);
    expect(
      (
        await prisma.order.findUniqueOrThrow({
          where: { publicId: a.body.publicId },
        })
      ).status,
    ).toBe("CANCELED");
  });

  it("perpanjangan terbuka untuk plan lama dibatalkan saat naik plan lunas", async () => {
    const token = await as("owner@example.com");
    await half({ currentPeriodEnd: new Date(Date.now() + 5 * DAY) });
    await container.resolve(RenewalService).createDue();
    const renewal = await prisma.order.findFirstOrThrow({
      where: { billingReason: "RENEWAL" },
    });
    expect(renewal.status).toBe("PENDING");
    const up = await request(app)
      .post(url())
      .set(token)
      .send({ planCode: "PRO" });
    await request(app)
      .post(`${API}/checkout/${up.body.publicId}/mock-pay`)
      .set(token)
      .expect(200);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: renewal.id } }))
        .status,
    ).toBe("CANCELED");
  });

  it("ditolak: plan tidak lebih tinggi (409), plan tak dikenal (404), langganan tidak berjalan (409), bukan OWNER (403)", async () => {
    const token = await as("owner@example.com");
    const same = await request(app)
      .post(url())
      .set(token)
      .send({ planCode: "BASIC" });
    expect(same.status).toBe(409);
    expect(same.body.code).toBe("checkout.upgradeNotHigher");
    expect(
      (await request(app).post(url()).set(token).send({ planCode: "NOPE" }))
        .status,
    ).toBe(404);
    expect(
      (await request(app).post(url()).set(token).send({ planCode: "CUSTOM1" }))
        .status,
    ).toBe(404);

    const m = await seedUser({ email: "mgr@example.com" });
    await prisma.merchantMember.create({
      data: {
        userId: m.id,
        merchantId: merchant.id,
        role: MerchantRole.MANAGER,
      },
    });
    const mgr = await as("mgr@example.com");
    expect((await request(app).get(url()).set(mgr)).status).toBe(403);
    expect(
      (await request(app).post(url()).set(mgr).send({ planCode: "PRO" }))
        .status,
    ).toBe(403);

    await half({ status: "PAST_DUE" });
    const late = await request(app)
      .post(url())
      .set(token)
      .send({ planCode: "PRO" });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("checkout.upgradeUnavailable");
    expect((await request(app).get(url()).set(token)).body.options).toEqual([]);
  });

  it("biaya Rp 0 (sudah membayar sebesar harga plan baru): langsung berlaku tanpa pembayaran", async () => {
    await half({ priceAmount: 300000 });
    const res = await request(app)
      .post(url())
      .set(await as("owner@example.com"))
      .send({ planCode: "PRO" });
    expect(res.status).toBe(201);
    const o = await prisma.order.findUniqueOrThrow({
      where: { publicId: res.body.publicId },
    });
    expect(o).toMatchObject({ status: "PAID", total: 0 });
    expect(await prisma.payment.count({ where: { orderId: o.id } })).toBe(0);
    expect(
      (await prisma.subscription.findUniqueOrThrow({ where: { id: subId } }))
        .planId,
    ).toBe(plans.PRO);
  });
});
