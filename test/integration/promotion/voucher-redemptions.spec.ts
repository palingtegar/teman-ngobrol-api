import request from "supertest";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedOrder,
  seedUser,
} from "../helpers";

// Riwayat pemakaian voucher: GET /vouchers/:id/redemptions (ADMIN dan SUPERADMIN).
describe("Voucher: riwayat pemakaian", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  let voucherId: number;

  const redeem = async (
    userId: number,
    status: "RESERVED" | "CONSUMED" | "RELEASED",
    amount: number,
  ) => {
    const plan = await prisma.plan.upsert({
      where: { code: "STARTER" },
      update: {},
      create: { code: "STARTER", name: "Starter", rank: 1, limits: {} },
    });
    const order = await seedOrder({
      userId,
      planId: plan.id,
      intervalMonths: 1,
      subtotal: 100000,
      total: 100000 - amount,
      voucherAmount: amount,
      status: status === "CONSUMED" ? "PAID" : "PENDING",
    });
    return prisma.voucherRedemption.create({
      data: {
        voucherId,
        userId,
        orderId: order.id,
        status,
        discountAmount: amount,
      },
    });
  };

  beforeEach(async () => {
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    const voucher = await prisma.voucher.create({
      data: {
        code: "HEMAT20",
        type: "PERCENT",
        value: 20,
        translations: { create: { locale: "id", name: "Hemat" } },
      },
    });
    voucherId = voucher.id;
  });

  it("tanpa token 401, USER 403, voucher tidak ada 404", async () => {
    expect(
      (await request(app).get(`${API}/vouchers/${voucherId}/redemptions`))
        .status,
    ).toBe(401);
    await seedUser({ email: "biasa@example.com" });
    expect(
      (
        await request(app)
          .get(`${API}/vouchers/${voucherId}/redemptions`)
          .set(await tokenOf("biasa@example.com"))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`${API}/vouchers/999999/redemptions`)
          .set(await tokenOf("admin@example.com"))
      ).status,
    ).toBe(404);
  });

  it("mengembalikan pembeli, tagihan, dan status; filter status dan pencarian", async () => {
    const a = await seedUser({ email: "andi@example.com", fullName: "Andi" });
    const b = await seedUser({ email: "budi@example.com", fullName: "Budi" });
    await redeem(a.id, "CONSUMED", 20000);
    await redeem(b.id, "RELEASED", 20000);
    await redeem(b.id, "RESERVED", 10000);
    const admin = await tokenOf("admin@example.com");

    const all = await request(app)
      .get(`${API}/vouchers/${voucherId}/redemptions`)
      .set(admin);
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(3);
    expect(all.body.data[0]).toMatchObject({
      user: { email: expect.any(String) },
      order: { plan: { code: "STARTER" }, total: expect.any(Number) },
    });

    const consumed = await request(app)
      .get(`${API}/vouchers/${voucherId}/redemptions?status=CONSUMED`)
      .set(admin);
    expect(
      consumed.body.data.map((r: { user: { email: string } }) => r.user.email),
    ).toEqual(["andi@example.com"]);

    const found = await request(app)
      .get(`${API}/vouchers/${voucherId}/redemptions?search=budi`)
      .set(admin);
    expect(found.body.data).toHaveLength(2);

    const sorted = await request(app)
      .get(
        `${API}/vouchers/${voucherId}/redemptions?sortBy=discountAmount&sortOrder=asc&take=1`,
      )
      .set(admin);
    expect(sorted.body.data[0].discountAmount).toBe(10000);
    expect(sorted.body.meta.total).toBe(3);
  });

  it("tidak memuat pemakaian voucher lain", async () => {
    const a = await seedUser({ email: "andi@example.com" });
    await redeem(a.id, "CONSUMED", 20000);
    const other = await prisma.voucher.create({
      data: {
        code: "LAIN",
        type: "FIXED",
        value: 5000,
        translations: { create: { locale: "id", name: "Lain" } },
      },
    });
    const res = await request(app)
      .get(`${API}/vouchers/${other.id}/redemptions`)
      .set(await tokenOf("admin@example.com"));
    expect(res.body.data).toHaveLength(0);
  });
});
