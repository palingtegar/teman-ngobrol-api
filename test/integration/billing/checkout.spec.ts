import request from "supertest";
import App from "../../../src/app";
import prisma from "../../../src/prisma";
import { API, bearer, installMailSpy, loginFull, seedUser } from "../helpers";

// Checkout plan: Order INITIAL (PENDING), voucher dipesan (RESERVED) lalu dipakai (CONSUMED)
// saat lunas, atau dilepas (RELEASED) saat dilepas manual atau Order kedaluwarsa.
describe("Checkout plan dan voucher", () => {
  const { app } = new App();
  installMailSpy();

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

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

  const buy = async (email: string, body: Record<string, unknown> = {}) =>
    request(app)
      .post(`${API}/checkout`)
      .set(await as(email))
      .send({
        planCode: "STARTER",
        intervalMonths: 1,
        buyerName: "Budi Santoso",
        buyerEmail: "budi@example.com",
        buyerPhone: "0812-3456 7890",
        ...body,
      });

  beforeEach(async () => {
    await seedUser({ email: "a@example.com" });
    await seedUser({ email: "b@example.com" });
    await prisma.plan.create({
      data: {
        code: "FREE",
        name: "FREE",
        limits: {},
        prices: { create: [{ intervalMonths: 1, amount: 0 }] },
      },
    });
    await prisma.plan.create({
      data: {
        code: "STARTER",
        name: "Starter",
        rank: 1,
        limits: {},
        prices: { create: [{ intervalMonths: 1, amount: 100000 }] },
      },
    });
  });

  it("tanpa token 401; periode tak dijual 404; plan CUSTOM tak bisa dibeli", async () => {
    expect((await request(app).post(`${API}/checkout`).send({})).status).toBe(
      401,
    );
    expect((await buy("a@example.com", { intervalMonths: 12 })).status).toBe(
      404,
    );
    await prisma.plan.create({
      data: {
        code: "CUSTOM1",
        name: "Custom",
        rank: 3,
        isCustom: true,
        limits: {},
        prices: { create: [{ intervalMonths: 1, amount: 500000 }] },
      },
    });
    expect((await buy("a@example.com", { planCode: "CUSTOM1" })).status).toBe(
      404,
    );
  });

  it("plan FREE: Order Rp 0 langsung PAID, Invoice Rp 0 terbit, tanpa Payment; dipakai ulang bila belum diklaim", async () => {
    const res = await buy("a@example.com", { planCode: "FREE" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "PAID",
      billingReason: "INITIAL",
      total: 0,
      intervalMonths: 0,
      claimed: false,
      plan: { code: "FREE" },
    });
    expect(res.body.paidAt).not.toBeNull();
    expect(res.body.paymentUrl).toBeNull();
    expect(await prisma.payment.count()).toBe(0);
    // Invoice Rp 0 tetap terbit dan langsung PAID.
    expect(res.body.invoice).toMatchObject({ status: "PAID" });
    expect(
      await prisma.invoice.findFirstOrThrow({ where: { status: "PAID" } }),
    ).toMatchObject({ total: 0, subtotal: 0 });
    // Membeli lagi sebelum diklaim memberi Order yang sama.
    const again = await buy("a@example.com", { planCode: "FREE" });
    expect(again.body.publicId).toBe(res.body.publicId);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.invoice.count()).toBe(1);
    // Voucher tidak berlaku untuk FREE.
    await mkVoucher();
    expect(
      (await buy("b@example.com", { planCode: "FREE", voucherCode: "HEMAT20" }))
        .status,
    ).toBe(400);
  });

  it("paket gratis lewat diskon: plan berharga + Discount 100% tanpa akhir = Order Rp 0, Invoice Rp 0, tanpa Payment", async () => {
    const d = await prisma.discount.create({
      data: {
        type: "PERCENT",
        value: 100,
        translations: { create: { locale: "id", name: "Gratis Selamanya" } },
      },
    });
    await prisma.planPrice.updateMany({
      where: { plan: { code: "STARTER" }, intervalMonths: 1 },
      data: { discountId: d.id },
    });
    const res = await buy("a@example.com");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "PAID",
      subtotal: 100000,
      discountAmount: 100000,
      total: 0,
      intervalMonths: 1,
      plan: { code: "STARTER" },
      invoice: { status: "PAID" },
    });
    // Tanpa pengecualian: tidak lewat jalur plan FREE, dan Order tidak dipakai ulang.
    expect(await prisma.payment.count()).toBe(0);
    expect(
      await prisma.invoice.findFirstOrThrow({ where: { total: 0 } }),
    ).toMatchObject({ subtotal: 100000, discountAmount: 100000 });
    const item = await prisma.orderItem.findFirstOrThrow();
    expect(item).toMatchObject({
      unitPrice: 100000,
      discountAmount: 100000,
      lineTotal: 0,
    });
    expect(item.discountId).toBe(d.id);
    // Order gratis yang belum diklaim dipakai ulang (tidak menumpuk Order gratis baru).
    const again = await buy("a@example.com");
    expect(again.body.publicId).toBe(res.body.publicId);
  });

  it("total sudah Rp 0 lewat diskon 100%: voucher ditolak 400 dan jatahnya tidak terpakai", async () => {
    const d = await prisma.discount.create({
      data: {
        type: "PERCENT",
        value: 100,
        translations: { create: { locale: "id", name: "Gratis Selamanya" } },
      },
    });
    await prisma.planPrice.updateMany({
      where: { plan: { code: "STARTER" }, intervalMonths: 1 },
      data: { discountId: d.id },
    });
    // Voucher yang boleh digabung dengan diskon: tanpa aturan ini ia lolos tanpa memotong apa pun.
    const v = await mkVoucher({ stackWithDiscount: true });
    const res = await buy("a@example.com", { voucherCode: "HEMAT20" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("checkout.voucherNothingToDiscount");
    expect(await prisma.order.count()).toBe(0);
    expect(
      await prisma.voucherRedemption.count({ where: { voucherId: v.id } }),
    ).toBe(0);
    // Preview memakai aturan yang sama.
    const preview = await request(app)
      .post(`${API}/checkout/preview`)
      .set(await as("a@example.com"))
      .send({ planCode: "STARTER", intervalMonths: 1, voucherCode: "HEMAT20" });
    expect(preview.status).toBe(400);
  });

  it("voucher yang menutup seluruh harga: langsung PAID dan voucher CONSUMED", async () => {
    const v = await mkVoucher({ code: "GRATIS", type: "PERCENT", value: 100 });
    const res = await buy("a@example.com", { voucherCode: "GRATIS" });
    expect(res.body).toMatchObject({ status: "PAID", total: 0 });
    const red = await prisma.voucherRedemption.findFirstOrThrow({
      where: { voucherId: v.id },
    });
    expect(red.status).toBe("CONSUMED");
    expect(
      (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
        .usedCount,
    ).toBe(1);
  });

  it("identitas pemesan wajib, divalidasi, dan disalin ke Order", async () => {
    for (const bad of [
      { buyerName: undefined },
      { buyerName: "A" },
      { buyerEmail: "bukan-email" },
      { buyerPhone: "123" },
      { buyerPhone: "08abc12345678" },
    ]) {
      expect((await buy("a@example.com", bad)).status).toBe(400);
    }
    expect(await prisma.order.count()).toBe(0);
    const res = await buy("a@example.com", {
      buyerName: "  Budi Santoso ",
      buyerEmail: " Budi@Example.COM ",
    });
    expect(res.status).toBe(201);
    // Spasi dan tanda hubung nomor dibuang; email huruf kecil.
    expect(res.body.buyer).toEqual({
      name: "Budi Santoso",
      email: "budi@example.com",
      phone: "081234567890",
    });
  });

  it("membuat Order INITIAL PENDING dengan batas bayar 1 jam, tanpa merchant, tanpa Invoice", async () => {
    const res = await buy("a@example.com");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "PENDING",
      billingReason: "INITIAL",
      invoice: null,
      subtotal: 100000,
      total: 100000,
      claimed: false,
    });
    const ms = new Date(res.body.dueAt).getTime() - Date.now();
    expect(ms).toBeGreaterThan(55 * 60 * 1000);
    expect(ms).toBeLessThanOrEqual(60 * 60 * 1000);
    // Payment attempt 1 dan tautan bayar dibuat bersama Order; Invoice terbit saat lunas.
    expect(res.body.paymentUrl).toContain("/checkout/");
    const pay = await prisma.payment.findFirstOrThrow();
    expect(pay).toMatchObject({
      attemptNo: 1,
      status: "PENDING",
      amount: 100000,
      provider: "DOKU",
    });
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("voucher: preview, dipesan saat dibuat, dipakai saat lunas", async () => {
    const v = await mkVoucher();
    const token = await as("a@example.com");
    const pre = await request(app)
      .post(`${API}/checkout/preview`)
      .set(token)
      .send({ planCode: "STARTER", intervalMonths: 1, voucherCode: "hemat20" });
    expect(pre.body).toMatchObject({ voucherAmount: 20000, total: 80000 });
    expect(
      (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
        .usedCount,
    ).toBe(0);

    const inv = await buy("a@example.com", { voucherCode: "HEMAT20" });
    expect(inv.body).toMatchObject({ voucherAmount: 20000, total: 80000 });
    expect(
      (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
        .usedCount,
    ).toBe(1);
    const red = await prisma.voucherRedemption.findFirstOrThrow({
      where: { voucherId: v.id },
    });
    expect(red.status).toBe("RESERVED");

    const id = inv.body.publicId;
    await request(app).post(`${API}/checkout/${id}/pay`).set(token).expect(200);
    const paid = await request(app)
      .post(`${API}/checkout/${id}/mock-pay`)
      .set(token);
    expect(paid.body).toMatchObject({ status: "PAID" });
    expect(paid.body.invoice).toMatchObject({ status: "PAID" });
    expect(
      (
        await prisma.voucherRedemption.findFirstOrThrow({
          where: { voucherId: v.id },
        })
      ).status,
    ).toBe("CONSUMED");
    // Idempoten: bayar lagi tidak mengubah apa pun.
    await request(app)
      .post(`${API}/checkout/${id}/mock-pay`)
      .set(token)
      .expect(200);
    expect(
      (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
        .usedCount,
    ).toBe(1);
  });

  it("batas per akun dan kuota total", async () => {
    await mkVoucher({ usageLimit: 1 });
    expect(
      (await buy("a@example.com", { voucherCode: "HEMAT20" })).status,
    ).toBe(201);
    // akun sama: batas per akun 1
    expect(
      (await buy("a@example.com", { voucherCode: "HEMAT20" })).status,
    ).toBe(400);
    // akun lain: kuota total habis
    expect(
      (await buy("b@example.com", { voucherCode: "HEMAT20" })).status,
    ).toBe(400);
  });

  it("memasang dan melepas voucher mengembalikan kuota", async () => {
    const v = await mkVoucher();
    const token = await as("a@example.com");
    const inv = await buy("a@example.com");
    const id = inv.body.publicId;
    const put = await request(app)
      .put(`${API}/checkout/${id}/voucher`)
      .set(token)
      .send({ voucherCode: "HEMAT20" });
    expect(put.body).toMatchObject({ total: 80000, voucherCode: "HEMAT20" });
    const del = await request(app)
      .delete(`${API}/checkout/${id}/voucher`)
      .set(token);
    expect(del.body).toMatchObject({ total: 100000, voucherCode: null });
    const row = await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } });
    expect(row.usedCount).toBe(0);
    expect(
      (
        await prisma.voucherRedemption.findFirstOrThrow({
          where: { voucherId: v.id },
        })
      ).status,
    ).toBe("RELEASED");
    // setelah dilepas, boleh dipasang lagi
    await request(app)
      .put(`${API}/checkout/${id}/voucher`)
      .set(token)
      .send({ voucherCode: "HEMAT20" })
      .expect(409);
  });

  it("Order kedaluwarsa menjadi EXPIRED dan voucher dilepas", async () => {
    const v = await mkVoucher();
    const token = await as("a@example.com");
    const inv = await buy("a@example.com", { voucherCode: "HEMAT20" });
    await prisma.order.update({
      where: { publicId: inv.body.publicId },
      data: { dueAt: new Date(Date.now() - 1000) },
    });
    const res = await request(app)
      .get(`${API}/checkout/${inv.body.publicId}`)
      .set(token);
    expect(res.body.status).toBe("EXPIRED");
    expect(await prisma.payment.count({ where: { status: "EXPIRED" } })).toBe(
      1,
    );
    expect(
      (await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } }))
        .usedCount,
    ).toBe(0);
    await request(app)
      .post(`${API}/checkout/${inv.body.publicId}/pay`)
      .set(token)
      .expect(409);
  });

  it("Order milik akun lain 404", async () => {
    const inv = await buy("a@example.com");
    const other = await as("b@example.com");
    expect(
      (
        await request(app)
          .get(`${API}/checkout/${inv.body.publicId}`)
          .set(other)
      ).status,
    ).toBe(404);
  });
});
