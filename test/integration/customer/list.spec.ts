import request from "supertest";
import App from "../../../src/app";
import {
  MerchantCustomerStatus,
  Role,
} from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedUser,
} from "../helpers";

// Daftar pelanggan lintas merchant untuk dashboard: /api/v1/customers.
// Hanya ADMIN dan SUPERADMIN; USER biasa 403.
describe("Pelanggan lintas merchant (admin)", () => {
  const { app } = new App();
  installMailSpy();

  let adminToken: string;
  let firstMerchant: { id: number; slug: string };
  let secondMerchant: { id: number; slug: string };

  const seedMerchant = async (slug: string, name: string) =>
    prisma.merchant.create({
      data: {
        slug,
        translations: {
          create: [
            { locale: "id", name },
            { locale: "en", name: `${name} EN` },
          ],
        },
      },
    });

  let seq = 0;
  const seedCustomer = async (
    merchantId: number,
    over: Partial<{
      fullName: string;
      status: MerchantCustomerStatus;
      email: string;
    }> = {},
  ) => {
    seq += 1;
    const customer = await prisma.customer.create({
      data: {
        email: over.email ?? `admin-pelanggan${seq}@test.local`,
        phone: `+62819${String(seq).padStart(7, "0")}`,
        fullName: over.fullName ?? `Pelanggan ${seq}`,
      },
    });
    const link = await prisma.merchantCustomer.create({
      data: {
        merchantId,
        customerId: customer.id,
        status: over.status ?? MerchantCustomerStatus.ACTIVE,
      },
    });
    return { customer, link };
  };

  const url = (query = "") => `${API}/customers${query}`;

  beforeEach(async () => {
    const admin = await seedUser({ email: "admin@test.local", role: Role.ADMIN });
    expect(admin.role).toBe(Role.ADMIN);
    const login = await loginFull(app, "admin@test.local");
    expect(login.status).toBe(200);
    adminToken = login.body.accessToken;

    firstMerchant = await seedMerchant("toko-satu", "Toko Satu");
    secondMerchant = await seedMerchant("toko-dua", "Toko Dua");
  });

  it("tanpa token -> 401", async () => {
    const res = await request(app).get(url());
    expect(res.status).toBe(401);
  });

  it("USER biasa -> 403", async () => {
    await seedUser({ email: "biasa@test.local" });
    const token = (await loginFull(app, "biasa@test.local")).body
      .accessToken as string;
    const res = await request(app).get(url()).set(bearer(token));
    expect(res.status).toBe(403);
  });

  it("ADMIN melihat semua baris dengan merchant dan nama pelanggan", async () => {
    await seedCustomer(firstMerchant.id, { fullName: "Budi Santoso" });
    await seedCustomer(secondMerchant.id, { fullName: "Siti Aminah" });
    const res = await request(app).get(url()).set(bearer(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    const budi = res.body.data.find(
      (r: { customer: { name: string } }) => r.customer.name === "Budi Santoso",
    );
    expect(budi).toMatchObject({
      merchant: { id: firstMerchant.id, name: "Toko Satu" },
      status: "ACTIVE",
      customer: {
        email: expect.stringContaining("@test.local"),
        phone: expect.stringMatching(/^\+62819/),
      },
    });
  });

  it("satu orang di dua merchant muncul dua kali", async () => {
    const { customer } = await seedCustomer(firstMerchant.id, {
      fullName: "Dewi Lestari",
    });
    await prisma.merchantCustomer.create({
      data: { merchantId: secondMerchant.id, customerId: customer.id },
    });
    const res = await request(app).get(url()).set(bearer(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    expect(
      res.body.data.filter(
        (r: { customer: { name: string } }) =>
          r.customer.name === "Dewi Lestari",
      ),
    ).toHaveLength(2);
  });

  it("filter merchant dan status", async () => {
    await seedCustomer(firstMerchant.id);
    await seedCustomer(secondMerchant.id, {
      status: MerchantCustomerStatus.BLOCKED,
    });
    const byMerchant = await request(app)
      .get(url(`?merchantId=${secondMerchant.id}`))
      .set(bearer(adminToken));
    expect(byMerchant.body.data).toHaveLength(1);
    expect(byMerchant.body.data[0].merchant.id).toBe(secondMerchant.id);

    const blocked = await request(app)
      .get(url("?status=BLOCKED"))
      .set(bearer(adminToken));
    expect(blocked.body.data).toHaveLength(1);
    expect(blocked.body.data[0].status).toBe("BLOCKED");
  });

  it("cari nama pelanggan atau nama merchant", async () => {
    await seedCustomer(firstMerchant.id, { fullName: "Andi Wijaya" });
    await seedCustomer(secondMerchant.id, { fullName: "Rina Marlina" });

    const byName = await request(app)
      .get(url("?search=Andi"))
      .set(bearer(adminToken));
    expect(byName.body.data).toHaveLength(1);
    expect(byName.body.data[0].customer.name).toBe("Andi Wijaya");

    const byMerchant = await request(app)
      .get(url("?search=Toko%20Dua"))
      .set(bearer(adminToken));
    expect(byMerchant.body.data).toHaveLength(1);
    expect(byMerchant.body.data[0].customer.name).toBe("Rina Marlina");
  });

  it("phone dicari sebagai awalan digit", async () => {
    const { customer } = await seedCustomer(firstMerchant.id);
    const res = await request(app)
      .get(url(`?search=${encodeURIComponent(customer.phone)}`))
      .set(bearer(adminToken));
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].customer.id).toBe(customer.publicId);
  });
});
