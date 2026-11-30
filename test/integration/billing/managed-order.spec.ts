import request from "supertest";
import { container } from "tsyringe";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import { CheckoutService } from "../../../src/modules/billing/checkout.service";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedOrder,
  seedUser,
} from "../helpers";

// Pesanan buatan admin untuk calon pemilik: halaman bayar tanpa login, kode klaim hanya
// untuk admin, dan klaim oleh admin (kode) atau pemilik (email sama).
describe("Pesanan buatan admin dan halaman bayar", () => {
  const { app } = new App();
  installMailSpy();

  const as = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return bearer(res.body.accessToken as string);
  };

  const create = async (body: Record<string, unknown> = {}, email = "admin@example.com") =>
    request(app)
      .post(`${API}/orders`)
      .set(await as(email))
      .send({
        planCode: "STARTER",
        intervalMonths: 1,
        beneficiaryEmail: "Pemilik@Example.com",
        beneficiaryName: "Bu Pemilik",
        ...body,
      });

  const settle = async (publicId: string) => {
    const pay = await prisma.payment.findFirstOrThrow({
      where: { order: { publicId }, status: "PENDING" },
    });
    await container.resolve(CheckoutService).confirmPayment({
      provider: pay.provider,
      providerRef: pay.providerRef!,
      eventId: `t:${pay.providerRef}`,
      payload: {},
      signatureValid: true,
    });
  };

  beforeEach(async () => {
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "biasa@example.com" });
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

  it("hanya ADMIN dan SUPERADMIN yang bisa membuat; email dinormalkan huruf kecil", async () => {
    expect(
      (await request(app).post(`${API}/orders`).send({})).status,
    ).toBe(401);
    expect((await create({}, "biasa@example.com")).status).toBe(403);
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "PENDING",
      beneficiaryEmail: "pemilik@example.com",
      claimCode: null,
      total: 100000,
    });
    expect(res.body.payUrl).toContain(`/pay/${res.body.publicId}`);
    const row = await prisma.order.findUniqueOrThrow({ where: { publicId: res.body.publicId } });
    expect(row.dueAt.getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);
  });

  it("halaman bayar tanpa login: ringkasan tanpa kode klaim; Order checkout biasa 404", async () => {
    const { body } = await create();
    const view = await request(app).get(`${API}/pay/${body.publicId}`);
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({
      status: "PENDING",
      total: 100000,
      beneficiary: "p***@example.com",
      paymentUrl: null,
    });
    expect(JSON.stringify(view.body)).not.toMatch(/claimCode/i);

    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: "STARTER" } });
    const normal = await seedOrder({ planId: plan.id, status: "PENDING" });
    expect((await request(app).get(`${API}/pay/${normal.publicId}`)).status).toBe(404);
    expect((await request(app).get(`${API}/pay/${crypto.randomUUID()}`)).status).toBe(404);
  });

  it("Bayar membuat satu Payment dan tautan; menekan lagi memakai tautan yang sama", async () => {
    const { body } = await create();
    const a = await request(app).post(`${API}/pay/${body.publicId}/pay`);
    expect(a.status).toBe(200);
    expect(a.body.paymentUrl).toBeTruthy();
    const b = await request(app).post(`${API}/pay/${body.publicId}/pay`);
    expect(b.body.paymentUrl).toBe(a.body.paymentUrl);
    expect(await prisma.payment.count({ where: { order: { publicId: body.publicId } } })).toBe(1);
  });

  it("lunas: kode klaim dibuat, hanya admin yang melihatnya, halaman bayar tidak", async () => {
    const { body } = await create();
    await request(app).post(`${API}/pay/${body.publicId}/pay`);
    await settle(body.publicId);

    const admin = await as("admin@example.com");
    const detail = await request(app).get(`${API}/orders/${body.id}`).set(admin);
    const byPublic = await request(app)
      .get(`${API}/orders/by-public/${body.publicId}`)
      .set(admin);
    expect(byPublic.status).toBe(200);
    expect(byPublic.body.id).toBe(body.id);
    expect(
      (await request(app).get(`${API}/orders/by-public/tidak-ada`).set(admin)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`${API}/orders/by-public/${body.publicId}`).set(await as("biasa@example.com"))).status,
    ).toBe(403);
    expect(detail.body.status).toBe("PAID");
    expect(detail.body.claimCode).toMatch(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){2}$/);
    const unclaimed = await request(app).get(`${API}/orders`).query({ claimed: false }).set(admin);
    expect(unclaimed.body.data.map((o: { id: number }) => o.id)).toContain(body.id);

    const pub = await request(app).get(`${API}/pay/${body.publicId}`);
    expect(pub.body.status).toBe("PAID");
    expect(JSON.stringify(pub.body)).not.toContain(detail.body.claimCode);
    expect((await request(app).post(`${API}/pay/${body.publicId}/pay`)).status).toBe(409);
  });

  it("tautan bayar mengarah ke /pay; mock-pay publik melunasi di luar production", async () => {
    const { body } = await create();
    const started = await request(app).post(`${API}/pay/${body.publicId}/pay`);
    expect(started.body.paymentUrl).toContain(`/pay/${body.publicId}`);
    const done = await request(app).post(`${API}/pay/${body.publicId}/mock-pay`);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe("PAID");
    const prod = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const { body: b2 } = await create();
      await request(app).post(`${API}/pay/${b2.publicId}/pay`);
      expect((await request(app).post(`${API}/pay/${b2.publicId}/mock-pay`)).status).toBe(404);
    } finally {
      process.env.NODE_ENV = prod;
    }
  });

  it("Order tidak dibayar lewat batas: EXPIRED dan tidak bisa dibayar", async () => {
    const { body } = await create();
    await prisma.order.update({ where: { id: body.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    const view = await request(app).get(`${API}/pay/${body.publicId}`);
    expect(view.body.status).toBe("EXPIRED");
    expect((await request(app).post(`${API}/pay/${body.publicId}/pay`)).status).toBe(409);
  });

  it("pemilik dengan email sama mengklaim sendiri; admin pembuat dan orang lain ditolak di jalur pengguna", async () => {
    const { body } = await create();
    await request(app).post(`${API}/pay/${body.publicId}/pay`);
    await settle(body.publicId);

    await seedUser({ email: "pemilik@example.com" });
    const owner = await as("pemilik@example.com");
    const list = await request(app).get(`${API}/checkout/claimable`).set(owner);
    expect(list.body.map((o: { publicId: string }) => o.publicId)).toContain(body.publicId);
    expect(
      (await request(app).get(`${API}/checkout/claimable`).set(await as("admin@example.com"))).body,
    ).toHaveLength(0);
    expect(
      (await request(app).get(`${API}/checkout/claimable`).set(await as("biasa@example.com"))).body,
    ).toHaveLength(0);

    const payload = {
      name: "Warung Pemilik",
      country: "ID",
      outlet: { name: "Utama" },
    };
    const wrong = await request(app).post(`${API}/merchants`).set(await as("admin@example.com"))
      .send({ ...payload, orderPublicId: body.publicId });
    expect(wrong.status).toBe(403);
    const ok = await request(app).post(`${API}/merchants`).set(owner)
      .send({ ...payload, orderPublicId: body.publicId });
    expect(ok.status).toBe(201);
    const row = await prisma.order.findUniqueOrThrow({ where: { id: body.id } });
    expect(row.merchantId).toBe(ok.body.id);
    // Setelah klaim, pemilik membaca pesanannya di Pesanan saya.
    const mine = await request(app).get(`${API}/checkout/mine/${body.publicId}`).set(owner);
    expect(mine.status).toBe(200);
  });

  it("sinkron ke akun calon pemilik: pesanan buatan admin tampil di Pesanan saya sejak dibuat, sampai dibayar", async () => {
    await seedUser({ email: "pemilik@example.com" });
    const owner = await as("pemilik@example.com");
    const { body } = await create();

    // Menunggu bayar: sudah tampil, ditandai managed, dibayar lewat halaman bayar.
    const pending = await request(app).get(`${API}/checkout/mine`).set(owner);
    expect(pending.status).toBe(200);
    expect(pending.body.data).toHaveLength(1);
    expect(pending.body.data[0]).toMatchObject({
      publicId: body.publicId,
      status: "PENDING",
      managed: true,
      canPay: true,
      canClaim: false,
    });
    const detail = await request(app).get(`${API}/checkout/mine/${body.publicId}`).set(owner);
    expect(detail.status).toBe(200);

    // Dibayar lewat tautan publik: akun yang sama langsung melihat statusnya dan boleh klaim.
    await request(app).post(`${API}/pay/${body.publicId}/pay`);
    await settle(body.publicId);
    const paid = await request(app).get(`${API}/checkout/mine`).set(owner);
    expect(paid.body.data[0]).toMatchObject({ status: "PAID", canPay: false, canClaim: true });
    const paidOnly = await request(app).get(`${API}/checkout/mine`).query({ status: "PAID" }).set(owner);
    expect(paidOnly.body.data).toHaveLength(1);

    // Akun lain tidak melihatnya; admin pembuat melihatnya tetapi tidak boleh klaim.
    await seedUser({ email: "lain@example.com" });
    expect((await request(app).get(`${API}/checkout/mine`).set(await as("lain@example.com"))).body.data).toHaveLength(0);
    expect((await request(app).get(`${API}/checkout/mine/${body.publicId}`).set(await as("lain@example.com"))).status).toBe(404);
    const adminList = await request(app).get(`${API}/checkout/mine`).set(await as("admin@example.com"));
    expect(adminList.body.data[0]).toMatchObject({ managed: true, canClaim: false });
  });

  it("daftar admin: tag sumber dan filter source (dibuat admin atau mandiri)", async () => {
    const admin = await as("admin@example.com");
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: "STARTER" } });
    const self = await seedOrder({ planId: plan.id, status: "PENDING" });
    const made = await create();

    const all = await request(app).get(`${API}/orders`).set(admin);
    const bySource = Object.fromEntries(all.body.data.map((o: { id: number; source: string }) => [o.id, o.source]));
    expect(bySource[made.body.id]).toBe("MANAGED");
    expect(bySource[self.id]).toBe("SELF");

    const managed = await request(app).get(`${API}/orders`).query({ source: "MANAGED" }).set(admin);
    expect(managed.body.data.map((o: { id: number }) => o.id)).toEqual([made.body.id]);
    const mine = await request(app).get(`${API}/orders`).query({ source: "SELF" }).set(admin);
    expect(mine.body.data.map((o: { id: number }) => o.id)).toEqual([self.id]);
    expect((await request(app).get(`${API}/orders`).query({ source: "LAIN" }).set(admin)).status).toBe(400);
  });

  it("proteksi klaim: kode atau publicId saja tidak cukup, wajib login dan peran atau email yang sesuai", async () => {
    const { body } = await create();
    await request(app).post(`${API}/pay/${body.publicId}/pay`);
    await settle(body.publicId);
    const code = (await prisma.order.findUniqueOrThrow({ where: { id: body.id } })).claimCode!;
    const merchant = {
      name: "Warung",
      country: "ID",
      outlet: { name: "Utama" },
    };
    const manage = {
      slug: "warung-proteksi",
      claimCode: code,
      ownerEmail: "pemilik@example.com",
      translations: [{ locale: "id", name: "Warung" }],
      outlet: { name: "Utama", address: { street: "Jl. A", subdistrictId: 1 } },
    };

    // Tanpa login: semua jalur klaim 401.
    expect((await request(app).post(`${API}/merchants`).send({ ...merchant, orderPublicId: body.publicId })).status).toBe(401);
    expect((await request(app).post(`${API}/merchants/manage`).send(manage)).status).toBe(401);
    expect((await request(app).get(`${API}/checkout/claimable`)).status).toBe(401);
    expect((await request(app).get(`${API}/orders/by-public/${body.publicId}`)).status).toBe(401);

    // Login tapi bukan admin: tidak bisa memakai kode lewat /manage.
    const biasa = await as("biasa@example.com");
    expect((await request(app).post(`${API}/merchants/manage`).set(biasa).send(manage)).status).toBe(403);
    // Login tapi email bukan calon pemilik: ditolak di jalur pengguna.
    expect((await request(app).post(`${API}/merchants`).set(biasa).send({ ...merchant, orderPublicId: body.publicId })).status).toBe(403);

    // Tidak ada yang terklaim oleh percobaan di atas.
    const row = await prisma.order.findUniqueOrThrow({ where: { id: body.id } });
    expect(row.merchantId).toBeNull();
    expect(await prisma.merchant.count({ where: { slug: "warung-proteksi" } })).toBe(0);
  });

  it("plan tak dijual atau tak ada -> 404; Rp 0 langsung PAID dengan kode", async () => {
    expect((await create({ planCode: "TIDAKADA" })).status).toBe(404);
    expect((await create({ intervalMonths: 12 })).status).toBe(404);
    await prisma.plan.create({
      data: { code: "FREE", name: "FREE", rank: 0, limits: {} },
    });
    const res = await create({ planCode: "FREE" });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("PAID");
    expect(res.body.claimCode).toBeTruthy();
  });
});
