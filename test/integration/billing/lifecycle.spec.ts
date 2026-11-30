import request from "supertest";
import { container } from "tsyringe";
import App from "../../../src/app";
import { MerchantRole } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import { RenewalService } from "../../../src/modules/billing/renewal.service";
import { PlanLimitsService } from "../../../src/modules/plan/plan-limits.service";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedLimitDefs,
  seedUser,
} from "../helpers";

const DAY = 24 * 60 * 60 * 1000;

// Flow 9: periode berakhir -> PAST_DUE (tenggang 7 hari, kuota tetap) -> lewat tenggang turun ke
// plan cadangan; kembali berlangganan lewat "Naik plan" dengan harga penuh.
describe("Siklus langganan: telat bayar dan turun plan", () => {
  const { app } = new App();
  installMailSpy();
  const svc = () => container.resolve(RenewalService);

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  let merchant: { id: number; slug: string };
  let subId: number;
  let plans: Record<string, number>;
  const billing = (p = "") =>
    `${API}/merchants/mine/${merchant.slug}/billing${p}`;

  /** Periode 1 bulan yang berakhir `days` hari dari sekarang (negatif = sudah lewat). */
  const endIn = (days: number, status: "ACTIVE" | "PAST_DUE" = "ACTIVE") =>
    prisma.subscription.update({
      where: { id: subId },
      data: {
        status,
        currentPeriodEnd: new Date(Date.now() + days * DAY),
        currentPeriodStart: new Date(Date.now() + (days - 30) * DAY),
      },
    });

  beforeEach(async () => {
    await seedLimitDefs();
    const owner = await seedUser({ email: "owner@example.com" });
    merchant = await prisma.merchant.create({
      data: {
        slug: `cyc-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Siklus" }] },
        outlets: { create: [{ name: "A" }, { name: "B" }, { name: "C" }] },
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
      limits: object,
      extra: object = {},
    ) =>
      (
        await prisma.plan.create({
          data: {
            code,
            name: code[0] + code.slice(1).toLowerCase(),
            rank,
            limits,
            prices: {
              create: [
                { intervalMonths: 1, amount },
                { intervalMonths: 12, amount: amount * 10 },
              ],
            },
            ...extra,
          },
        })
      ).id;
    plans = {
      BASIC: await mk("BASIC", 1, 50000, { outlets: 1 }, { isFallback: true }),
      PRO: await mk("PRO", 2, 100000, { outlets: 5 }),
      ULTRA: await mk("ULTRA", 3, 200000, {}),
    };
    subId = (
      await prisma.subscription.create({
        data: {
          merchantId: merchant.id,
          planId: plans.PRO,
          intervalMonths: 1,
          priceAmount: 100000,
        },
      })
    ).id;
  });

  it("periode berakhir: ACTIVE menjadi PAST_DUE dan kuota plan lama tetap berlaku selama tenggang", async () => {
    await endIn(1);
    expect(await svc().markPastDue()).toBe(0); // belum berakhir
    await endIn(-1);
    expect(await svc().markPastDue()).toBe(1);
    expect(
      (await prisma.subscription.findUniqueOrThrow({ where: { id: subId } }))
        .status,
    ).toBe("PAST_DUE");
    // Masih PRO: batas outlet 5, bukan 1.
    const lim = await prisma.$transaction((tx) =>
      container
        .resolve(PlanLimitsService)
        .limitForMerchant(tx, merchant.id, "outlets"),
    );
    expect(lim.plan.code).toBe("PRO");
    expect(lim.limit).toBe(5);
    expect(await svc().downgradeExpired()).toBe(0); // masih dalam tenggang
  });

  it("di dalam tenggang: bayar perpanjangan memulihkan ACTIVE dari sekarang", async () => {
    await endIn(-3, "PAST_DUE");
    expect(await svc().createDue()).toBe(1);
    const o = await prisma.order.findFirstOrThrow({
      where: { billingReason: "RENEWAL" },
    });
    const token = await as("owner@example.com");
    await request(app)
      .post(`${API}/checkout/${o.publicId}/pay`)
      .set(token)
      .expect(200);
    await request(app)
      .post(`${API}/checkout/${o.publicId}/mock-pay`)
      .set(token)
      .expect(200);
    const sub = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.planId).toBe(plans.PRO);
    expect(sub.currentPeriodEnd!.getTime()).toBeGreaterThan(
      Date.now() + 25 * DAY,
    );
  });

  it("lewat tenggang: langganan lama EXPIRED, merchant turun ke plan cadangan, Order terbuka ditutup, tidak ada data terhapus", async () => {
    await endIn(-3, "PAST_DUE");
    await svc().createDue(); // Order RENEWAL terbuka (due_at = now + 1 hari karena tenggang hampir habis)
    const open = await prisma.order.findFirstOrThrow({
      where: { billingReason: "RENEWAL" },
    });
    expect(open.status).toBe("PENDING");

    await endIn(-8, "PAST_DUE"); // lewat 7 hari tenggang
    expect(await svc().downgradeExpired()).toBe(1);
    expect(await svc().downgradeExpired()).toBe(0); // tidak dobel

    const old = await prisma.subscription.findUniqueOrThrow({
      where: { id: subId },
    });
    expect(old.status).toBe("EXPIRED");
    const live = await prisma.subscription.findFirstOrThrow({
      where: { merchantId: merchant.id, status: "ACTIVE" },
    });
    expect(live).toMatchObject({
      planId: plans.BASIC,
      intervalMonths: 0,
      priceAmount: 0,
      currentPeriodEnd: null,
    });
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: open.id } })).status,
    ).toBe("EXPIRED");
    expect(
      (await prisma.invoice.findFirstOrThrow({ where: { orderId: open.id } }))
        .status,
    ).toBe("VOID");

    // Kuota plan cadangan menahan penambahan (batas 1) tetapi 3 outlet yang ada tidak dihapus.
    expect(
      await prisma.outlet.count({
        where: { merchantId: merchant.id, deletedAt: null },
      }),
    ).toBe(3);
    const lim = await prisma.$transaction((tx) =>
      container
        .resolve(PlanLimitsService)
        .limitForMerchant(tx, merchant.id, "outlets"),
    );
    expect(lim).toMatchObject({ limit: 1 });
    expect(lim.plan.code).toBe("BASIC");
    // Penyapu tidak membuat Order perpanjangan lagi untuk plan tanpa periode.
    expect(await svc().createDue()).toBe(0);
  });

  it("GET billing: PAST_DUE memuat batas tenggang dan plan tujuan; setelah turun memuat langganan sebelumnya", async () => {
    const token = await as("owner@example.com");
    await endIn(-3, "PAST_DUE");
    const a = await request(app).get(billing()).set(token);
    expect(a.body.subscription.status).toBe("PAST_DUE");
    expect(new Date(a.body.subscription.graceEndsAt).getTime()).toBe(
      new Date(a.body.subscription.currentPeriodEnd).getTime() + 7 * DAY,
    );
    expect(a.body.fallbackPlan).toEqual({ code: "BASIC", name: "Basic" });
    expect(a.body.renewal.canRenew).toBe(true);

    await endIn(-8, "PAST_DUE");
    await svc().downgradeExpired();
    const b = await request(app).get(billing()).set(token);
    expect(b.body.subscription).toMatchObject({
      isFallback: true,
      intervalMonths: 0,
      graceEndsAt: null,
    });
    expect(b.body.previous).toMatchObject({ plan: { code: "PRO" } });
    expect(b.body.fallbackPlan).toEqual({ code: "BASIC", name: "Basic" });
    expect(b.body.renewal.canRenew).toBe(false);
  });

  it("kembali berlangganan: dari plan cadangan, opsi plan x periode dengan harga penuh; lunas memulai periode baru dari sekarang", async () => {
    await endIn(-8, "PAST_DUE");
    await svc().downgradeExpired();
    const token = await as("owner@example.com");
    const opts = await request(app).get(billing("/upgrade")).set(token);
    expect(opts.body.fresh).toBe(true);
    expect(
      opts.body.options.map(
        (o: {
          plan: { code: string };
          intervalMonths: number;
          amount: number;
        }) => [o.plan.code, o.intervalMonths, o.amount],
      ),
    ).toEqual([
      ["PRO", 1, 100000],
      ["PRO", 12, 1000000],
      ["ULTRA", 1, 200000],
      ["ULTRA", 12, 2000000],
    ]);

    // Periode wajib dipilih; plan yang sama dengan cadangan tidak bisa.
    expect(
      (
        await request(app)
          .post(billing("/upgrade"))
          .set(token)
          .send({ planCode: "PRO" })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(billing("/upgrade"))
          .set(token)
          .send({ planCode: "BASIC", intervalMonths: 1 })
      ).status,
    ).toBe(409);

    const res = await request(app)
      .post(billing("/upgrade"))
      .set(token)
      .send({ planCode: "pro", intervalMonths: 12 });
    expect(res.status).toBe(201);
    const o = await prisma.order.findUniqueOrThrow({
      where: { publicId: res.body.publicId },
      include: { items: true },
    });
    expect(o).toMatchObject({
      billingReason: "UPGRADE_PRORATA",
      total: 1000000,
    });
    expect(o.items[0].intervalMonths).toBe(12);

    const before = Date.now();
    await request(app)
      .post(`${API}/checkout/${o.publicId}/mock-pay`)
      .set(token)
      .expect(200);
    const live = await prisma.subscription.findFirstOrThrow({
      where: { merchantId: merchant.id, status: "ACTIVE" },
    });
    expect(live).toMatchObject({
      planId: plans.PRO,
      intervalMonths: 12,
      priceAmount: 1000000,
    });
    expect(live.currentPeriodStart.getTime()).toBeGreaterThanOrEqual(
      before - 5000,
    );
    expect(live.currentPeriodEnd!.getTime()).toBeGreaterThan(
      Date.now() + 360 * DAY,
    );
    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: o.id },
    });
    expect(item.periodEnd!.getTime()).toBe(live.currentPeriodEnd!.getTime());
    // Hanya satu langganan berjalan (indeks unik parsial).
    expect(
      await prisma.subscription.count({
        where: {
          merchantId: merchant.id,
          status: { in: ["ACTIVE", "PAST_DUE", "TRIALING"] },
        },
      }),
    ).toBe(1);
  });

  it("getFreePlan mengutamakan plan cadangan; hanya satu cadangan (indeks unik) dan harus aktif serta standar (CHECK)", async () => {
    const free = await prisma.$transaction((tx) =>
      container.resolve(PlanLimitsService).getFreePlan(tx),
    );
    expect(free.code).toBe("BASIC");
    await expect(
      prisma.plan.update({
        where: { id: plans.PRO },
        data: { isFallback: true },
      }),
    ).rejects.toThrow();
    await prisma.plan.update({
      where: { id: plans.BASIC },
      data: { isFallback: false },
    });
    await prisma.plan.update({
      where: { id: plans.PRO },
      data: { isFallback: true },
    });
    expect(
      (
        await prisma.$transaction((tx) =>
          container.resolve(PlanLimitsService).getFreePlan(tx),
        )
      ).code,
    ).toBe("PRO");
    await expect(
      prisma.plan.update({
        where: { id: plans.PRO },
        data: { isActive: false },
      }),
    ).rejects.toThrow();
  });
});
