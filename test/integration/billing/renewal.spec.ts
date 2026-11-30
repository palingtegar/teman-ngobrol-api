import request from "supertest";
import { container } from "tsyringe";
import App from "../../../src/app";
import { MerchantRole } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import { RenewalService } from "../../../src/modules/billing/renewal.service";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  mailbox,
  seedUser,
} from "../helpers";

const DAY = 24 * 60 * 60 * 1000;

// Perpanjangan (Flow 7): penyapu membuat Order RENEWAL H-7, pengingat, "Perpanjang sekarang",
// dan lunas = periode diperpanjang.
describe("Perpanjangan langganan", () => {
  const { app } = new App();
  installMailSpy();
  const renewals = () => container.resolve(RenewalService);

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  let merchant: { id: number; slug: string };
  let planId: number;
  let subId: number;
  let ownerId: number;

  /** Langganan 1 bulan yang berakhir `days` hari dari sekarang. */
  const setEnd = async (
    days: number,
    status: "ACTIVE" | "PAST_DUE" = "ACTIVE",
  ) => {
    const end = new Date(Date.now() + days * DAY);
    await prisma.subscription.update({
      where: { id: subId },
      data: {
        status,
        currentPeriodEnd: end,
        currentPeriodStart: new Date(end.getTime() - 30 * DAY),
      },
    });
    return end;
  };

  beforeEach(async () => {
    const owner = await seedUser({
      email: "owner@example.com",
      fullName: "Budi Owner",
    });
    ownerId = owner.id;
    const m = await prisma.merchant.create({
      data: {
        slug: `renew-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Renew" }] },
      },
    });
    merchant = m;
    await prisma.merchantMember.create({
      data: { userId: owner.id, merchantId: m.id, role: MerchantRole.OWNER },
    });
    const plan = await prisma.plan.create({
      data: {
        code: "PRO",
        name: "Pro",
        rank: 2,
        limits: {},
        prices: { create: [{ intervalMonths: 1, amount: 100000 }] },
      },
    });
    planId = plan.id;
    const sub = await prisma.subscription.create({
      data: {
        merchantId: m.id,
        planId,
        intervalMonths: 1,
        priceAmount: 100000,
      },
    });
    subId = sub.id;
  });

  it("penyapu: Order RENEWAL + Invoice ISSUED untuk periode yang tinggal 7 hari; tidak dobel; yang masih jauh dilewati", async () => {
    const end = await setEnd(5);
    expect(await renewals().createDue()).toBe(1);
    expect(await renewals().createDue()).toBe(0);
    const o = await prisma.order.findFirstOrThrow({
      where: { merchantId: merchant.id },
      include: { items: true, invoices: true },
    });
    expect(o).toMatchObject({
      billingReason: "RENEWAL",
      status: "PENDING",
      subtotal: 100000,
      total: 100000,
      createdByUserId: null,
      buyerEmail: "owner@example.com",
    });
    expect(o.dueAt.getTime()).toBe(end.getTime() + 7 * DAY);
    expect(o.items[0]).toMatchObject({
      subscriptionId: subId,
      planCode: "PRO",
      intervalMonths: 1,
    });
    expect(o.invoices).toHaveLength(1);
    expect(o.invoices[0].status).toBe("ISSUED");
  });

  it("periode masih jauh (lebih dari 7 hari) atau tanpa batas akhir: tidak dibuat", async () => {
    await setEnd(20);
    expect(await renewals().createDue()).toBe(0);
    await prisma.subscription.update({
      where: { id: subId },
      data: { intervalMonths: 0, currentPeriodEnd: null },
    });
    expect(await renewals().createDue()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
  });

  it("bayar: periode diperpanjang dari akhir periode berjalan (bersambung), Invoice PAID, kejadian tercatat", async () => {
    const end = await setEnd(5);
    await renewals().createDue();
    const o = await prisma.order.findFirstOrThrow({
      where: { merchantId: merchant.id },
    });
    const token = await as("owner@example.com");
    await request(app)
      .post(`${API}/checkout/${o.publicId}/pay`)
      .set(token)
      .expect(200);
    const paid = await request(app)
      .post(`${API}/checkout/${o.publicId}/mock-pay`)
      .set(token)
      .expect(200);
    expect(paid.body).toMatchObject({
      status: "PAID",
      billingReason: "RENEWAL",
    });
    expect(paid.body.merchant).toMatchObject({ slug: merchant.slug });

    const sub = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.currentPeriodStart.getTime()).toBe(end.getTime());
    expect(sub.currentPeriodEnd!.getUTCMonth()).toBe(
      new Date(end.getTime()).getUTCMonth() === 11
        ? 0
        : new Date(end.getTime()).getUTCMonth() + 1,
    );
    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: o.id },
    });
    expect(item.periodStart!.getTime()).toBe(end.getTime());
    expect(item.periodEnd!.getTime()).toBe(sub.currentPeriodEnd!.getTime());
    expect(
      (await prisma.invoice.findFirstOrThrow({ where: { orderId: o.id } }))
        .status,
    ).toBe("PAID");
    const ev = await prisma.orderEvent.findFirst({
      where: { orderId: o.id, eventType: "SUBSCRIPTION_RENEWED" },
    });
    expect(ev).not.toBeNull();
  });

  it("sudah lewat periode (PAST_DUE) lalu bayar: periode baru mulai dari sekarang, status ACTIVE", async () => {
    await setEnd(-2, "PAST_DUE");
    expect(await renewals().createDue()).toBe(1);
    const o = await prisma.order.findFirstOrThrow({
      where: { merchantId: merchant.id },
    });
    const token = await as("owner@example.com");
    await request(app)
      .post(`${API}/checkout/${o.publicId}/pay`)
      .set(token)
      .expect(200);
    const before = Date.now();
    await request(app)
      .post(`${API}/checkout/${o.publicId}/mock-pay`)
      .set(token)
      .expect(200);
    const sub = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.currentPeriodStart.getTime()).toBeGreaterThanOrEqual(
      before - 5000,
    );
    expect(sub.currentPeriodEnd!.getTime()).toBeGreaterThan(
      Date.now() + 25 * DAY,
    );
  });

  it("diskon 100%: Order RENEWAL langsung PAID dan periode diperpanjang tanpa pembayaran", async () => {
    const d = await prisma.discount.create({
      data: {
        type: "PERCENT",
        value: 100,
        translations: { create: { locale: "id", name: "Gratis" } },
      },
    });
    await prisma.planPrice.updateMany({
      where: { planId },
      data: { discountId: d.id },
    });
    const end = await setEnd(3);
    expect(await renewals().createDue()).toBe(1);
    const o = await prisma.order.findFirstOrThrow({
      where: { merchantId: merchant.id },
    });
    expect(o).toMatchObject({ status: "PAID", total: 0 });
    expect(await prisma.payment.count()).toBe(0);
    const sub = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    expect(sub.currentPeriodStart.getTime()).toBe(end.getTime());
  });

  it("Perpanjang sekarang: 409 bila masih jauh, 201 dalam 30 hari terakhir dan mengembalikan Order yang sama; hanya OWNER", async () => {
    const token = await as("owner@example.com");
    const url = `${API}/merchants/mine/${merchant.slug}/billing`;
    await setEnd(45);
    const early = await request(app).post(`${url}/renew`).set(token);
    expect(early.status).toBe(409);
    expect(early.body.code).toBe("checkout.renewalNotYet");
    expect((await request(app).get(url).set(token)).body.renewal.canRenew).toBe(
      false,
    );

    await setEnd(20);
    expect((await request(app).get(url).set(token)).body.renewal).toEqual({
      open: null,
      canRenew: true,
    });
    const first = await request(app).post(`${url}/renew`).set(token);
    expect(first.status).toBe(201);
    const again = await request(app).post(`${url}/renew`).set(token);
    expect(again.body.publicId).toBe(first.body.publicId);
    expect(
      await prisma.order.count({ where: { billingReason: "RENEWAL" } }),
    ).toBe(1);
    const b = await request(app).get(url).set(token);
    expect(b.body.renewal.canRenew).toBe(false);
    expect(b.body.renewal.open).toMatchObject({
      publicId: first.body.publicId,
      total: 100000,
    });
    // Order RENEWAL tanpa pembuat (aturan database); peminta tercatat di jejak kejadian.
    const created = await prisma.order.findFirstOrThrow({
      where: { publicId: first.body.publicId },
      include: { events: true },
    });
    expect(created.createdByUserId).toBeNull();
    expect(
      created.events.find((e) => e.eventType === "ORDER_CREATED")?.actorUserId,
    ).toBe(ownerId);

    const m = await seedUser({ email: "mgr@example.com" });
    await prisma.merchantMember.create({
      data: {
        userId: m.id,
        merchantId: merchant.id,
        role: MerchantRole.MANAGER,
      },
    });
    expect(
      (
        await request(app)
          .post(`${url}/renew`)
          .set(await as("mgr@example.com"))
      ).status,
    ).toBe(403);
  });

  it("harga perpanjangan tidak dijual lagi: penyapu melewati, permintaan 409 renewalUnavailable", async () => {
    await setEnd(3);
    await prisma.planPrice.updateMany({
      where: { planId },
      data: { isActive: false },
    });
    expect(await renewals().createDue()).toBe(0);
    const res = await request(app)
      .post(`${API}/merchants/mine/${merchant.slug}/billing/renew`)
      .set(await as("owner@example.com"));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("checkout.renewalUnavailable");
  });

  it("pengingat: H-7, H-3, H-1 masing-masing sekali (jarak 20 jam), lalu berhenti", async () => {
    const now = new Date();
    await setEnd(6.5);
    await renewals().createDue(now);
    const o = () =>
      prisma.order.findFirstOrThrow({ where: { merchantId: merchant.id } });
    // H-7: terkirim; panggilan lagi tidak mengirim ulang.
    expect(await renewals().remindDue(now)).toBe(1);
    expect(await renewals().remindDue(now)).toBe(0);
    expect(mailbox.calls).toHaveLength(1);
    expect(mailbox.calls[0]).toMatchObject({
      to: "owner@example.com",
      template: "notification",
    });
    expect(mailbox.calls[0].ctx.body).toContain(
      `/checkout/${(await o()).publicId}`,
    );
    expect((await o()).reminderCount).toBe(1);

    // H-3: belum waktunya sampai sisa 3 hari.
    expect(await renewals().remindDue(new Date(now.getTime() + 2 * DAY))).toBe(
      0,
    );
    expect(await renewals().remindDue(new Date(now.getTime() + 4 * DAY))).toBe(
      1,
    );
    // H-1
    expect(await renewals().remindDue(new Date(now.getTime() + 6 * DAY))).toBe(
      1,
    );
    expect((await o()).reminderCount).toBe(3);
    // Habis: tidak ada lagi.
    expect(await renewals().remindDue(new Date(now.getTime() + 7 * DAY))).toBe(
      0,
    );
    expect(mailbox.calls).toHaveLength(3);
  });
});
