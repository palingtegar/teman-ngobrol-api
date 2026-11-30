import request from "supertest";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import { CheckoutService } from "../../../src/modules/billing/checkout.service";
import { nextNumber } from "../../../src/modules/billing/number-sequence";
import prisma from "../../../src/prisma";
import { container } from "tsyringe";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedOrder,
  seedUser,
} from "../helpers";

// Order, Payment, Invoice (Modul 9): penomoran, konfirmasi lunas idempoten, kedaluwarsa,
// batal, invarian lintas tabel, dan penjaga database (CHECK, indeks parsial, trigger).
describe("Order, Payment, Invoice", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  const buy = async (email: string, body: Record<string, unknown> = {}) =>
    request(app)
      .post(`${API}/checkout`)
      .set(await tokenOf(email))
      .send({
        planCode: "STARTER",
        intervalMonths: 1,
        buyerName: "Budi Santoso",
        buyerEmail: "budi@example.com",
        buyerPhone: "081234567890",
        ...body,
      });

  const mkVoucher = (data: Record<string, unknown> = {}) =>
    prisma.voucher.create({
      data: {
        code: "HEMAT20",
        type: "PERCENT",
        value: 20,
        translations: { create: { locale: "id", name: "Hemat 20" } },
        ...data,
      },
    });

  let starterId: number;

  beforeEach(async () => {
    await seedUser({ email: "a@example.com" });
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "biasa@example.com" });
    const plan = await prisma.plan.create({
      data: {
        code: "STARTER",
        name: "Starter",
        rank: 1,
        limits: {},
        prices: { create: [{ intervalMonths: 1, amount: 100000 }] },
      },
    });
    starterId = plan.id;
  });

  describe("penomoran", () => {
    it("format ORD-TAHUN-urut 6 digit dan tidak ganda saat dua transaksi bersamaan", async () => {
      const year = new Date().getFullYear();
      const numbers = await Promise.all(
        Array.from({ length: 8 }, () =>
          prisma.$transaction((tx) => nextNumber(tx, "ORD")),
        ),
      );
      expect(new Set(numbers).size).toBe(8);
      for (const n of numbers)
        expect(n).toMatch(new RegExp(`^ORD-${year}-\\d{6}$`));
      expect(
        numbers.map((n) => Number(n.slice(-6))).sort((a, b) => a - b),
      ).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      // Awalan terpisah: urutan PAY mulai dari 1.
      expect(await prisma.$transaction((tx) => nextNumber(tx, "PAY"))).toBe(
        `PAY-${year}-000001`,
      );
    });

    it("checkout memberi nomor ORD dan PAY; Invoice INV terbit saat lunas", async () => {
      const res = await buy("a@example.com");
      expect(res.body.orderNo).toMatch(/^ORD-\d{4}-000001$/);
      const pay = await prisma.payment.findFirstOrThrow();
      expect(pay.paymentNo).toMatch(/^PAY-\d{4}-000001$/);
      const token = await tokenOf("a@example.com");
      const paid = await request(app)
        .post(`${API}/checkout/${res.body.publicId}/mock-pay`)
        .set(token);
      expect(paid.body.invoice.invoiceNo).toMatch(/^INV-\d{4}-000001$/);
    });
  });

  describe("checkout", () => {
    it("total lebih dari Rp 0: Order PENDING, satu OrderItem berisi salinan, Payment attempt 1", async () => {
      const res = await buy("a@example.com");
      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId: res.body.publicId },
        include: { items: true, payments: true, invoices: true },
      });
      expect(order).toMatchObject({
        status: "PENDING",
        orderType: "SUBSCRIPTION",
        billingReason: "INITIAL",
        currency: "IDR",
        taxAmount: 0,
        merchantId: null,
      });
      expect(order.items).toHaveLength(1);
      expect(order.items[0]).toMatchObject({
        planCode: "STARTER",
        itemName: "Starter",
        intervalMonths: 1,
        quantity: 1,
        unitPrice: 100000,
        lineTotal: 100000,
        subscriptionId: null,
        periodStart: null,
      });
      expect(order.items[0].planPriceId).not.toBeNull();
      expect(order.payments).toHaveLength(1);
      expect(order.payments[0]).toMatchObject({
        attemptNo: 1,
        status: "PENDING",
        amount: order.total,
      });
      expect(order.invoices).toHaveLength(0);
      expect(
        await prisma.orderEvent.count({
          where: { eventType: "ORDER_CREATED" },
        }),
      ).toBe(1);
    });

    it("total Rp 0 lewat voucher 100%: PAID, Invoice Rp 0, tanpa Payment, voucher CONSUMED", async () => {
      await mkVoucher({ code: "GRATIS", value: 100 });
      const res = await buy("a@example.com", { voucherCode: "GRATIS" });
      expect(res.body).toMatchObject({ status: "PAID", total: 0 });
      expect(await prisma.payment.count()).toBe(0);
      const inv = await prisma.invoice.findFirstOrThrow();
      expect(inv).toMatchObject({
        status: "PAID",
        total: 0,
        voucherAmount: 100000,
        paymentId: null,
        currency: "IDR",
      });
      expect(inv.buyerName).toBe("Budi Santoso");
      expect(inv.lines).toEqual([
        expect.objectContaining({ name: "Starter", unitPrice: 100000 }),
      ]);
      expect((await prisma.voucherRedemption.findFirstOrThrow()).status).toBe(
        "CONSUMED",
      );
    });

    it("invarian lintas tabel: subtotal Order = jumlah baris, Payment.amount = Order.total (juga setelah voucher)", async () => {
      await mkVoucher();
      const res = await buy("a@example.com", { voucherCode: "HEMAT20" });
      const check = async () => {
        const o = await prisma.order.findUniqueOrThrow({
          where: { publicId: res.body.publicId },
          include: { items: true },
        });
        expect(o.subtotal).toBe(
          o.items.reduce((n, i) => n + i.unitPrice * i.quantity, 0),
        );
        expect(o.discountAmount).toBe(
          o.items.reduce((n, i) => n + i.discountAmount, 0),
        );
        expect(o.total).toBe(
          o.subtotal - o.discountAmount - o.voucherAmount + o.taxAmount,
        );
        const live = await prisma.payment.findMany({
          where: { orderId: o.id, status: "PENDING" },
        });
        expect(live).toHaveLength(1);
        expect(live[0].amount).toBe(o.total);
        expect(live[0].currency).toBe(o.currency);
      };
      await check();
      // Melepas voucher mengganti Payment: lama EXPIRED, baru attempt berikutnya.
      await request(app)
        .delete(`${API}/checkout/${res.body.publicId}/voucher`)
        .set(await tokenOf("a@example.com"))
        .expect(200);
      await check();
      expect(
        (await prisma.payment.findMany({ orderBy: { attemptNo: "asc" } })).map(
          (p) => [p.attemptNo, p.status],
        ),
      ).toEqual([
        [1, "EXPIRED"],
        [2, "PENDING"],
      ]);
    });
  });

  describe("bayar lagi", () => {
    it("tautan masih berlaku dipakai ulang; kedaluwarsa menjadi EXPIRED dan percobaan baru dibuat", async () => {
      const res = await buy("a@example.com");
      const token = await tokenOf("a@example.com");
      const id = res.body.publicId;
      const first = res.body.paymentUrl;
      const again = await request(app)
        .post(`${API}/checkout/${id}/pay`)
        .set(token);
      expect(again.body.paymentUrl).toBe(first);
      expect(await prisma.payment.count()).toBe(1);

      await prisma.payment.updateMany({
        data: { paymentUrlExpiresAt: new Date(Date.now() - 1000) },
      });
      const stale = await request(app).get(`${API}/checkout/${id}`).set(token);
      expect(stale.body.paymentUrl).toBeNull();
      const next = await request(app)
        .post(`${API}/checkout/${id}/pay`)
        .set(token);
      expect(next.body.paymentUrl).not.toBeNull();
      const pays = await prisma.payment.findMany({
        orderBy: { attemptNo: "asc" },
      });
      expect(pays.map((p) => [p.attemptNo, p.status])).toEqual([
        [1, "EXPIRED"],
        [2, "PENDING"],
      ]);
    });
  });

  describe("konfirmasi lunas", () => {
    it("idempoten: id kejadian sama dua kali dan Order yang sudah PAID tidak berubah", async () => {
      const res = await buy("a@example.com");
      const pay = await prisma.payment.findFirstOrThrow();
      const svc = container.resolve(CheckoutService);
      const input = {
        provider: pay.provider,
        providerRef: pay.providerRef!,
        eventId: "evt-1",
        payload: { ok: true },
        signatureValid: true,
      };
      expect((await svc.confirmPayment(input)).result).toBe("PROCESSED");
      expect((await svc.confirmPayment(input)).result).toBe("DUPLICATE");
      // Kejadian lain untuk Payment yang sama pada Order yang sudah PAID: diabaikan.
      expect(
        (await svc.confirmPayment({ ...input, eventId: "evt-2" })).result,
      ).toBe("IGNORED");

      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId: res.body.publicId },
      });
      expect(order.status).toBe("PAID");
      expect(order.paidAt).not.toBeNull();
      expect(await prisma.invoice.count()).toBe(1);
      expect(
        (await prisma.payment.findUniqueOrThrow({ where: { id: pay.id } }))
          .status,
      ).toBe("CONFIRMED");
      const inv = await prisma.invoice.findFirstOrThrow();
      expect(inv).toMatchObject({
        status: "PAID",
        paymentId: pay.id,
        total: order.total,
      });
      const events = await prisma.paymentWebhookEvent.findMany({
        orderBy: { id: "asc" },
      });
      expect(events.map((e) => e.status)).toEqual(["PROCESSED", "IGNORED"]);
      expect(events[0].attempts).toBe(1);
    });

    it("Payment tidak ditemukan atau tanda tangan salah: IGNORED, Order tidak berubah", async () => {
      const res = await buy("a@example.com");
      const svc = container.resolve(CheckoutService);
      const pay = await prisma.payment.findFirstOrThrow();
      expect(
        (
          await svc.confirmPayment({
            provider: "DOKU",
            providerRef: "TIDAK-ADA",
            eventId: "e1",
            payload: {},
            signatureValid: true,
          })
        ).result,
      ).toBe("IGNORED");
      expect(
        (
          await svc.confirmPayment({
            provider: "DOKU",
            providerRef: pay.providerRef!,
            eventId: "e2",
            payload: {},
            signatureValid: false,
          })
        ).result,
      ).toBe("IGNORED");
      expect(
        (
          await prisma.order.findUniqueOrThrow({
            where: { publicId: res.body.publicId },
          })
        ).status,
      ).toBe("PENDING");
    });

    it("lunas setelah Order EXPIRED: notifikasi FAILED (boleh diproses ulang), Order tetap EXPIRED", async () => {
      const res = await buy("a@example.com");
      await prisma.order.update({
        where: { publicId: res.body.publicId },
        data: { dueAt: new Date(Date.now() - 1000) },
      });
      const svc = container.resolve(CheckoutService);
      await svc.expireDue();
      const pay = await prisma.payment.findFirstOrThrow();
      const out = await svc.confirmPayment({
        provider: pay.provider,
        providerRef: pay.providerRef!,
        eventId: "telat",
        payload: {},
        signatureValid: true,
      });
      expect(out.result).toBe("FAILED");
      const ev = await prisma.paymentWebhookEvent.findFirstOrThrow();
      expect(ev).toMatchObject({ status: "FAILED", processedAt: null });
      expect(ev.lastError).toContain("EXPIRED");
      expect(
        (
          await prisma.order.findUniqueOrThrow({
            where: { publicId: res.body.publicId },
          })
        ).status,
      ).toBe("EXPIRED");
    });
  });

  describe("kedaluwarsa dan batal", () => {
    it("kedaluwarsa: Order EXPIRED, Payment EXPIRED, kuota voucher kembali, jejak tercatat", async () => {
      const v = await mkVoucher();
      const res = await buy("a@example.com", { voucherCode: "HEMAT20" });
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
          .usedCount,
      ).toBe(1);
      await prisma.order.update({
        where: { publicId: res.body.publicId },
        data: { dueAt: new Date(Date.now() - 1000) },
      });
      expect(await container.resolve(CheckoutService).expireDue()).toBe(1);
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
          .usedCount,
      ).toBe(0);
      expect(
        (await prisma.voucherRedemption.findFirstOrThrow()).releaseReason,
      ).toBe("EXPIRED");
      expect((await prisma.payment.findFirstOrThrow()).status).toBe("EXPIRED");
      expect(
        await prisma.orderEvent.count({ where: { eventType: "EXPIRED" } }),
      ).toBe(1);
      // Penyapu kedua tidak menyentuh apa pun.
      expect(await container.resolve(CheckoutService).expireDue()).toBe(0);
    });

    it("batal: hanya ADMIN, hanya PENDING; voucher kembali; Order PAID ditolak 409", async () => {
      const v = await mkVoucher();
      const res = await buy("a@example.com", { voucherCode: "HEMAT20" });
      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId: res.body.publicId },
      });
      const user = await tokenOf("biasa@example.com");
      expect(
        (await request(app).post(`${API}/orders/${order.id}/cancel`).set(user))
          .status,
      ).toBe(403);
      const admin = await tokenOf("admin@example.com");
      const out = await request(app)
        .post(`${API}/orders/${order.id}/cancel`)
        .set(admin);
      expect(out.status).toBe(200);
      expect(out.body.status).toBe("CANCELED");
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
          .usedCount,
      ).toBe(0);
      expect(
        (await prisma.voucherRedemption.findFirstOrThrow()).releaseReason,
      ).toBe("CANCELED");
      expect((await prisma.payment.findFirstOrThrow()).status).toBe("EXPIRED");
      const ev = await prisma.orderEvent.findFirstOrThrow({
        where: { eventType: "CANCELED" },
      });
      expect(ev.actorUserId).not.toBeNull();
      // Batal dua kali dan membatalkan Order PAID: 409.
      expect(
        (await request(app).post(`${API}/orders/${order.id}/cancel`).set(admin))
          .status,
      ).toBe(409);
      const paid = await seedOrder({ userId: null, planId: starterId });
      expect(
        (await request(app).post(`${API}/orders/${paid.id}/cancel`).set(admin))
          .status,
      ).toBe(409);
    });
  });

  describe("terbit ulang Invoice", () => {
    it("hanya Invoice ISSUED pada Order PENDING; PAID final (409)", async () => {
      const admin = await tokenOf("admin@example.com");
      const paid = await seedOrder({ userId: null, planId: starterId });
      await prisma.invoice.create({
        data: {
          orderId: paid.id,
          invoiceNo: "INV-T-1",
          status: "PAID",
          paidAt: new Date(),
          sellerName: "Revisitly",
          lines: [],
          subtotal: paid.subtotal,
          discountAmount: paid.discountAmount,
          total: paid.total,
        },
      });
      expect(
        (
          await request(app)
            .post(`${API}/orders/${paid.id}/invoices`)
            .set(admin)
        ).status,
      ).toBe(409);

      // RENEWAL: Invoice ISSUED terbit saat Order dibuat; Order tetap PENDING.
      const m = await prisma.merchant.create({ data: { slug: "toko-a" } });
      const renewal = await seedOrder({
        userId: null,
        planId: starterId,
        billingReason: "RENEWAL",
        merchantId: m.id,
        status: "PENDING",
        dueAt: new Date(Date.now() + 86_400_000),
      });
      const first = await prisma.invoice.create({
        data: {
          orderId: renewal.id,
          invoiceNo: "INV-T-2",
          status: "ISSUED",
          sellerName: "Revisitly",
          lines: [],
          subtotal: renewal.subtotal,
          discountAmount: renewal.discountAmount,
          total: renewal.total,
        },
      });
      const out = await request(app)
        .post(`${API}/orders/${renewal.id}/invoices`)
        .set(admin);
      expect(out.status).toBe(201);
      const all = await prisma.invoice.findMany({
        where: { orderId: renewal.id },
        orderBy: { id: "asc" },
      });
      expect(all.map((i) => i.status)).toEqual(["VOID", "ISSUED"]);
      expect(all[1].supersedesInvoiceId).toBe(first.id);
      expect(all[1].invoiceNo).not.toBe(first.invoiceNo);
      expect(
        await prisma.orderEvent.count({
          where: { eventType: "INVOICE_REISSUED" },
        }),
      ).toBe(1);
    });
  });

  describe("penjaga database", () => {
    const paidWithInvoice = async () => {
      const o = await seedOrder({ userId: null, planId: starterId });
      const inv = await prisma.invoice.create({
        data: {
          orderId: o.id,
          invoiceNo: `INV-T-${o.id}`,
          status: "PAID",
          paidAt: new Date(),
          sellerName: "Revisitly",
          lines: [],
          subtotal: o.subtotal,
          discountAmount: o.discountAmount,
          total: o.total,
        },
      });
      return { o, inv };
    };

    it("Invoice tidak berubah setelah terbit, PAID final, tidak bisa dihapus", async () => {
      const { inv } = await paidWithInvoice();
      await expect(
        prisma.invoice.update({
          where: { id: inv.id },
          data: { sellerName: "Lain" },
        }),
      ).rejects.toThrow(/tidak boleh diubah/);
      await expect(
        prisma.invoice.update({
          where: { id: inv.id },
          data: { status: "VOID" },
        }),
      ).rejects.toThrow(/final/);
      await expect(
        prisma.invoice.delete({ where: { id: inv.id } }),
      ).rejects.toThrow(/tidak boleh dihapus/);
    });

    it("OrderEvent hanya ditambah", async () => {
      const { o } = await paidWithInvoice();
      const ev = await prisma.orderEvent.create({
        data: { orderId: o.id, eventType: "CLAIMED" },
      });
      await expect(
        prisma.orderEvent.update({
          where: { id: ev.id },
          data: { eventType: "X" },
        }),
      ).rejects.toThrow(/hanya boleh ditambah/);
      await expect(
        prisma.orderEvent.delete({ where: { id: ev.id } }),
      ).rejects.toThrow();
    });

    it("satu Invoice aktif per Order; satu Payment PENDING dan satu CONFIRMED per Order", async () => {
      const { o } = await paidWithInvoice();
      await expect(
        prisma.invoice.create({
          data: {
            orderId: o.id,
            invoiceNo: "INV-T-DUA",
            status: "ISSUED",
            sellerName: "Revisitly",
            lines: [],
            subtotal: o.subtotal,
            discountAmount: o.discountAmount,
            total: o.total,
          },
        }),
      ).rejects.toThrow();
      const pay = (n: number, status: "PENDING" | "CONFIRMED") =>
        prisma.payment.create({
          data: {
            orderId: o.id,
            paymentNo: `PAY-T-${n}`,
            attemptNo: n,
            status,
            amount: o.total,
            providerRef: `REF-${n}`,
          },
        });
      await pay(1, "PENDING");
      await expect(pay(2, "PENDING")).rejects.toThrow();
      await pay(3, "CONFIRMED");
      await expect(pay(4, "CONFIRMED")).rejects.toThrow();
    });

    it("CHECK: total harus sesuai rumus, PAID wajib paid_at, mata uang IDR, kepemilikan RENEWAL", async () => {
      const base = {
        orderNo: "ORD-T-X",
        billingReason: "INITIAL" as const,
        subtotal: 100,
        total: 100,
        dueAt: new Date(),
      };
      await expect(
        prisma.order.create({ data: { ...base, total: 90 } }),
      ).rejects.toThrow(/orders_total_formula/);
      await expect(
        prisma.order.create({ data: { ...base, status: "PAID" } }),
      ).rejects.toThrow(/orders_paid_needs_paid_at/);
      await expect(
        prisma.order.create({ data: { ...base, currency: "USD" } }),
      ).rejects.toThrow(/orders_currency_idr/);
      await expect(
        prisma.order.create({ data: { ...base, billingReason: "RENEWAL" } }),
      ).rejects.toThrow(/orders_owner_by_reason/);
      await expect(
        prisma.order.create({ data: { ...base, billingReason: null } }),
      ).rejects.toThrow(/orders_billing_reason_by_type/);
      const o = await prisma.order.create({ data: base });
      await expect(
        prisma.orderItem.create({
          data: {
            orderId: o.id,
            planId: starterId,
            itemName: "x",
            intervalMonths: 1,
            unitPrice: 100,
            lineTotal: 99,
          },
        }),
      ).rejects.toThrow(/order_items_line_total/);
      await expect(
        prisma.orderItem.create({
          data: {
            orderId: o.id,
            itemName: "x",
            intervalMonths: 1,
            unitPrice: 100,
            lineTotal: 100,
          },
        }),
      ).rejects.toThrow(/order_items_subscription_needs_plan/);
    });

    it("data keuangan tidak dihapus: Merchant dengan Order atau langganan ditolak (RESTRICT)", async () => {
      const m = await prisma.merchant.create({ data: { slug: "toko-b" } });
      await seedOrder({
        userId: null,
        planId: starterId,
        billingReason: "UPGRADE_PRORATA",
        merchantId: m.id,
      });
      await expect(
        prisma.merchant.delete({ where: { id: m.id } }),
      ).rejects.toThrow();
    });
  });

  describe("pesanan saya (sisi pengguna)", () => {
    it("hanya milik sendiri atau merchant yang ia OWNER; aturan bayar dan klaim dari API", async () => {
      const a = await prisma.user.findFirstOrThrow({
        where: { email: "a@example.com" },
      });
      const other = await prisma.user.findFirstOrThrow({
        where: { email: "biasa@example.com" },
      });
      const mine = (email: string, q = "") =>
        tokenOf(email).then((t) =>
          request(app).get(`${API}/checkout/mine${q}`).set(t),
        );

      // a: pending bisa bayar, lunas belum diklaim bisa diklaim, kedaluwarsa tidak bisa apa-apa.
      const pending = await seedOrder({
        userId: a.id,
        planId: starterId,
        status: "PENDING",
        paidAt: null,
        total: 100000,
        dueAt: new Date(Date.now() + 3600_000),
      });
      const lateDue = await seedOrder({
        userId: a.id,
        planId: starterId,
        status: "PENDING",
        paidAt: null,
        dueAt: new Date(Date.now() - 1000),
      });
      const paid = await seedOrder({ userId: a.id, planId: starterId });
      await seedOrder({
        userId: a.id,
        planId: starterId,
        status: "EXPIRED",
        paidAt: null,
      });
      // lain: Order pengguna lain tidak boleh terlihat.
      await seedOrder({ userId: other.id, planId: starterId });
      // RENEWAL buatan sistem milik merchant yang a jadi OWNER.
      const m = await prisma.merchant.create({ data: { slug: "toko-owner" } });
      await prisma.merchantMember.create({
        data: { userId: a.id, merchantId: m.id, role: "OWNER" },
      });
      const renewal = await seedOrder({
        userId: null,
        planId: starterId,
        billingReason: "RENEWAL",
        merchantId: m.id,
        status: "PENDING",
        paidAt: null,
        dueAt: new Date(Date.now() + 86_400_000),
      });

      const res = await mine("a@example.com");
      expect(res.status).toBe(200);
      const byNo = new Map<string, any>(
        res.body.data.map((o: { orderNo: string }) => [o.orderNo, o]),
      );
      expect(res.body.data).toHaveLength(5);
      expect(byNo.get(pending.orderNo)).toMatchObject({
        canPay: true,
        canClaim: false,
        item: { type: "SUBSCRIPTION", name: "Starter" },
      });
      expect(byNo.get(lateDue.orderNo)).toMatchObject({
        status: "PENDING",
        canPay: false,
      });
      expect(byNo.get(paid.orderNo)).toMatchObject({
        canPay: false,
        canClaim: true,
        merchant: null,
      });
      // Order RENEWAL: OWNER melihat, tetapi bukan pembeli sehingga tidak bisa "klaim".
      expect(byNo.get(renewal.orderNo)).toMatchObject({
        canPay: true,
        canClaim: false,
        merchant: { slug: "toko-owner" },
      });
      // Urutan terbaru dulu.
      const times = res.body.data.map((o: { createdAt: string }) =>
        new Date(o.createdAt).getTime(),
      );
      expect(times).toEqual([...times].sort((x, y) => y - x));

      // Pengguna lain hanya melihat miliknya.
      expect((await mine("biasa@example.com")).body.data).toHaveLength(1);
      // Tab status dan paginasi dihitung di API.
      expect(
        (await mine("a@example.com", "?status=PAID")).body.data,
      ).toHaveLength(1);
      expect(
        (await mine("a@example.com", "?status=EXPIRED,CANCELED")).body.data,
      ).toHaveLength(1);
      const page = await mine("a@example.com", "?take=2&page=3");
      expect(page.body.data).toHaveLength(1);
      expect(page.body.meta).toMatchObject({ total: 5, page: 3 });
      // Dasar tombol "muat lebih banyak": hasNext benar di halaman tengah, salah di halaman terakhir.
      const first = await mine("a@example.com", "?take=2&page=1");
      expect(first.body.meta).toMatchObject({
        page: 1,
        hasNext: true,
        totalPages: 3,
      });
      expect(page.body.meta.hasNext).toBe(false);
      // Jenis pesanan: produk dan tiket (belum ada di data) tidak mengembalikan apa pun.
      expect(
        (await mine("a@example.com", "?orderType=SUBSCRIPTION")).body.data,
      ).toHaveLength(5);
      expect(
        (await mine("a@example.com", "?orderType=PRODUCT,TICKET")).body.data,
      ).toHaveLength(0);
      expect((await mine("a@example.com", "?orderType=KONSER")).status).toBe(
        400,
      );
      expect((await mine("a@example.com", "?status=BUKAN")).status).toBe(400);
      expect((await request(app).get(`${API}/checkout/mine`)).status).toBe(401);
    });
  });

  describe("detail pesanan saya", () => {
    it("pembeli dan OWNER merchant boleh; orang lain 404; payments tanpa referensi penyedia, Invoice VOID dan peristiwa internal tidak ikut", async () => {
      const res = await buy("a@example.com");
      const publicId = res.body.publicId as string;
      const a = await tokenOf("a@example.com");
      await request(app)
        .post(`${API}/checkout/${publicId}/mock-pay`)
        .set(a)
        .expect(200);
      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId },
      });
      // Invoice VOID tambahan (mis. hasil terbit ulang) tidak boleh terlihat pembeli.
      await prisma.invoice.create({
        data: {
          orderId: order.id,
          invoiceNo: "INV-T-VOID",
          status: "VOID",
          sellerName: "Revisitly",
          lines: [],
          subtotal: 1,
          total: 1,
        },
      });

      const get = (token: Record<string, string>, id = publicId) =>
        request(app).get(`${API}/checkout/mine/${id}`).set(token);
      const d = await get(a);
      expect(d.status).toBe(200);
      expect(d.body).toMatchObject({
        orderNo: order.orderNo,
        status: "PAID",
        subtotal: 100000,
        total: 100000,
        canPay: false,
        canClaim: true,
        buyer: { name: "Budi Santoso", email: "budi@example.com" },
        items: [
          expect.objectContaining({ name: "Starter", lineTotal: 100000 }),
        ],
        payments: [
          expect.objectContaining({ attemptNo: 1, status: "CONFIRMED" }),
        ],
      });
      expect(d.body.payments[0]).not.toHaveProperty("providerRef");
      expect(d.body.payments[0]).not.toHaveProperty("paymentNo");
      expect(
        d.body.invoices.map((i: { invoiceNo: string }) => i.invoiceNo),
      ).not.toContain("INV-T-VOID");
      expect(d.body.invoices).toHaveLength(1);
      const types = d.body.events.map((e: { type: string }) => e.type);
      expect(types).toEqual(
        expect.arrayContaining([
          "ORDER_CREATED",
          "PAYMENT_CONFIRMED",
          "INVOICE_ISSUED",
        ]),
      );
      expect(types).not.toContain("PAYMENT_STARTED");
      expect(d.body.events[0]).not.toHaveProperty("actor");

      // Pengguna lain 404; UUID acak 404; tanpa login 401.
      expect((await get(await tokenOf("biasa@example.com"))).status).toBe(404);
      expect(
        (await get(a, "00000000-0000-4000-8000-000000000000")).status,
      ).toBe(404);
      expect(
        (await request(app).get(`${API}/checkout/mine/${publicId}`)).status,
      ).toBe(401);

      // OWNER merchant yang memiliki Order itu ikut boleh membaca.
      const m = await prisma.merchant.create({ data: { slug: "toko-detail" } });
      const owner = await prisma.user.findFirstOrThrow({
        where: { email: "biasa@example.com" },
      });
      await prisma.merchantMember.create({
        data: { userId: owner.id, merchantId: m.id, role: "OWNER" },
      });
      await prisma.order.update({
        where: { id: order.id },
        data: { merchantId: m.id },
      });
      const asOwner = await get(await tokenOf("biasa@example.com"));
      expect(asOwner.status).toBe(200);
      // Bukan pembeli: tidak bisa mengklaim.
      expect(asOwner.body).toMatchObject({
        canClaim: false,
        merchant: { slug: "toko-detail" },
      });
    });
  });

  describe("PDF Invoice", () => {
    const pdf = (token: Record<string, string> | null, no: string) => {
      const r = request(app).get(`${API}/invoices/${no}/pdf`);
      if (token) r.set(token);
      return r.buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    };

    it("pembeli, OWNER merchant, dan staf boleh mengunduh; orang lain dan format salah 404", async () => {
      const res = await buy("a@example.com");
      const a = await tokenOf("a@example.com");
      await request(app)
        .post(`${API}/checkout/${res.body.publicId}/mock-pay`)
        .set(a)
        .expect(200);
      const inv = await prisma.invoice.findFirstOrThrow();

      const mine = await pdf(a, inv.invoiceNo);
      expect(mine.status).toBe(200);
      expect(mine.headers["content-type"]).toContain("application/pdf");
      expect(mine.headers["content-disposition"]).toContain(
        `Invoice-${inv.invoiceNo}.pdf`,
      );
      expect(mine.headers["cache-control"]).toBe("no-store");
      expect((mine.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");

      // Staf (ADMIN) boleh; pengguna lain 404; format salah 404; tanpa login 401.
      expect(
        (await pdf(await tokenOf("admin@example.com"), inv.invoiceNo)).status,
      ).toBe(200);
      expect(
        (await pdf(await tokenOf("biasa@example.com"), inv.invoiceNo)).status,
      ).toBe(404);
      expect((await pdf(a, "INV-2026-999999")).status).toBe(404);
      expect((await pdf(a, "bukan-nomor")).status).toBe(404);
      expect((await pdf(null, inv.invoiceNo)).status).toBe(401);

      // OWNER merchant yang memiliki pesanan ikut boleh.
      const m = await prisma.merchant.create({ data: { slug: "toko-pdf" } });
      const owner = await prisma.user.findFirstOrThrow({
        where: { email: "biasa@example.com" },
      });
      await prisma.merchantMember.create({
        data: { userId: owner.id, merchantId: m.id, role: "OWNER" },
      });
      await prisma.order.update({
        where: { id: inv.orderId },
        data: { merchantId: m.id },
      });
      expect(
        (await pdf(await tokenOf("biasa@example.com"), inv.invoiceNo)).status,
      ).toBe(200);
    });
  });

  describe("dashboard Pesanan", () => {
    it("daftar: tab status, pencarian, urutan, klaim, dan paginasi dihitung di API; hanya ADMIN", async () => {
      const a = await prisma.user.findFirstOrThrow({
        where: { email: "a@example.com" },
      });
      await seedOrder({ userId: a.id, planId: starterId, total: 800000 });
      await seedOrder({
        userId: a.id,
        planId: starterId,
        total: 500000,
        status: "PENDING",
        paidAt: null,
      });
      await seedOrder({
        userId: a.id,
        planId: starterId,
        total: 900000,
        status: "EXPIRED",
        paidAt: null,
      });
      const admin = await tokenOf("admin@example.com");
      const get = (q: string) =>
        request(app).get(`${API}/orders${q}`).set(admin);

      expect(
        (
          await request(app)
            .get(`${API}/orders`)
            .set(await tokenOf("biasa@example.com"))
        ).status,
      ).toBe(403);
      expect((await request(app).get(`${API}/orders`)).status).toBe(401);

      const all = await get("");
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(3);
      const pend = await get("?status=PENDING");
      expect(pend.body.data.map((o: { status: string }) => o.status)).toEqual([
        "PENDING",
      ]);
      const two = await get(
        "?status=PENDING,EXPIRED&sortBy=total&sortOrder=desc",
      );
      expect(two.body.data.map((o: { total: number }) => o.total)).toEqual([
        900000, 500000,
      ]);
      const byNo = await get(`?search=${all.body.data[0].orderNo}`);
      expect(byNo.body.data).toHaveLength(1);
      const byMail = await get("?search=a@example.com");
      expect(byMail.body.data).toHaveLength(3);
      const none = await get("?search=tidak-ada-orang");
      expect(none.body.data).toHaveLength(0);
      const paged = await get("?take=2&page=2&sortBy=total&sortOrder=asc");
      expect(paged.body.data).toHaveLength(1);
      expect((await get("?status=BUKAN")).status).toBe(400);

      // Filter klaim: hanya Order lunas. Order PENDING tanpa merchant tidak ikut "belum diklaim".
      const m = await prisma.merchant.create({ data: { slug: "toko-klaim" } });
      await seedOrder({
        userId: a.id,
        planId: starterId,
        total: 700000,
        merchantId: m.id,
      });
      const yes = await get("?claimed=true");
      expect(yes.body.data).toHaveLength(1);
      expect(yes.body.data[0].merchant).toMatchObject({ slug: "toko-klaim" });
      const no = await get("?claimed=false");
      // Dari 4 Order tanpa merchant, hanya yang PAID (satu) yang dihitung.
      expect(no.body.data).toHaveLength(1);
      expect(no.body.data[0]).toMatchObject({ status: "PAID", merchant: null });
      // Digabung tab status non-PAID: tidak ada hasil.
      expect(
        (await get("?claimed=false&status=PENDING")).body.data,
      ).toHaveLength(0);
      expect((await get("?claimed=mungkin")).status).toBe(400);
    });

    it("jenis pesanan: filter SUBSCRIPTION, PRODUCT, TICKET dan bentuk item per jenis", async () => {
      const a = await prisma.user.findFirstOrThrow({
        where: { email: "a@example.com" },
      });
      await seedOrder({ userId: a.id, planId: starterId });
      const mk = (
        type: "PRODUCT" | "TICKET",
        no: string,
        name: string,
        qty: number,
        unit: number,
      ) =>
        prisma.order.create({
          data: {
            orderNo: no,
            orderType: type,
            createdByUserId: a.id,
            subtotal: unit * qty,
            total: unit * qty,
            dueAt: new Date(),
            items: {
              create: {
                itemType: type,
                itemName: name,
                intervalMonths: 0,
                quantity: qty,
                unitPrice: unit,
                lineTotal: unit * qty,
              },
            },
          },
        });
      await mk("PRODUCT", "ORD-T-P1", "Tote Bag Revisitly", 2, 85000);
      await mk("TICKET", "ORD-T-T1", "Workshop Loyalty 101", 1, 250000);
      const admin = await tokenOf("admin@example.com");
      const get = (q: string) =>
        request(app).get(`${API}/orders${q}`).set(admin);

      expect((await get("")).body.data).toHaveLength(3);
      const sub = await get("?orderType=SUBSCRIPTION");
      expect(sub.body.data).toHaveLength(1);
      expect(sub.body.data[0].item).toMatchObject({
        type: "SUBSCRIPTION",
        code: "STARTER",
        intervalMonths: 12,
      });
      const prod = await get("?orderType=PRODUCT");
      expect(prod.body.data).toHaveLength(1);
      expect(prod.body.data[0]).toMatchObject({
        orderType: "PRODUCT",
        billingReason: null,
        item: {
          type: "PRODUCT",
          name: "Tote Bag Revisitly",
          quantity: 2,
          intervalMonths: null,
          code: null,
        },
      });
      const tick = await get("?orderType=TICKET");
      expect(tick.body.data.map((o: { orderNo: string }) => o.orderNo)).toEqual(
        ["ORD-T-T1"],
      );
      expect(
        (await get("?orderType=SUBSCRIPTION,TICKET")).body.data,
      ).toHaveLength(2);
      expect((await get("?orderType=KONSER")).status).toBe(400);
    });

    it("detail: item, Payment, Invoice, dan linimasa", async () => {
      const res = await buy("a@example.com");
      await request(app)
        .post(`${API}/checkout/${res.body.publicId}/mock-pay`)
        .set(await tokenOf("a@example.com"))
        .expect(200);
      const order = await prisma.order.findUniqueOrThrow({
        where: { publicId: res.body.publicId },
      });
      const d = await request(app)
        .get(`${API}/orders/${order.id}`)
        .set(await tokenOf("admin@example.com"));
      expect(d.status).toBe(200);
      expect(d.body).toMatchObject({
        orderNo: order.orderNo,
        status: "PAID",
        items: [
          expect.objectContaining({ name: "Starter", lineTotal: 100000 }),
        ],
        payments: [
          expect.objectContaining({ attemptNo: 1, status: "CONFIRMED" }),
        ],
        invoices: [expect.objectContaining({ status: "PAID" })],
        claim: null,
      });
      expect(d.body.events.map((e: { type: string }) => e.type)).toEqual(
        expect.arrayContaining([
          "ORDER_CREATED",
          "PAYMENT_STARTED",
          "PAYMENT_CONFIRMED",
          "INVOICE_ISSUED",
        ]),
      );
      expect(
        (
          await request(app)
            .get(`${API}/orders/999999`)
            .set(await tokenOf("admin@example.com"))
        ).status,
      ).toBe(404);
    });
  });
});
