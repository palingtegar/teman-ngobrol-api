import request from "supertest";
import App from "../../../src/app";
import {
  MerchantCustomerStatus,
  MerchantRole,
} from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedFreePlan,
  seedUser,
} from "../helpers";

// Pelanggan merchant dari konsol: /merchants/mine/:slug/customers.
// Semua anggota melihat daftar; kontak dan catatan hanya OWNER/MANAGER/platform.
describe("Pelanggan merchant", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  let merchant: { id: number; slug: string };
  let ownerToken: string;
  let staffToken: string;
  let managerToken: string;

  const addMember = async (email: string, role: MerchantRole) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.merchantMember.create({
      data: { userId: u.id, merchantId: merchant.id, role, outletId: null },
    });
  };

  let phoneSeq = 0;
  const seedCustomer = async (
    over: Partial<{
      fullName: string;
      displayName: string | null;
      status: MerchantCustomerStatus;
      notes: string | null;
    }> = {},
  ) => {
    phoneSeq += 1;
    const phone = `+62812${String(phoneSeq).padStart(7, "0")}`;
    const email = `pelanggan${phoneSeq}@test.local`;
    const customer = await prisma.customer.create({
      data: {
        email,
        phone,
        fullName: over.fullName ?? `Pelanggan ${phoneSeq}`,
        displayName: over.displayName ?? null,
        birthDate: new Date("1995-05-05"),
      },
    });
    const membership = await prisma.merchantCustomer.create({
      data: {
        merchantId: merchant.id,
        customerId: customer.id,
        status: over.status ?? MerchantCustomerStatus.ACTIVE,
        notes: over.notes ?? null,
      },
    });
    return { customer, membership };
  };

  const url = (path = "") =>
    `${API}/merchants/mine/${merchant.slug}/customers${path}`;

  beforeEach(async () => {
    await seedFreePlan({ outlets: 1, staff: 2, customers: 20 });
    const m = await prisma.merchant.create({
      data: {
        slug: `pelanggan-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Pelanggan" }] },
        outlets: { create: [{ name: "Pusat" }] },
      },
    });
    merchant = m;

    for (const [email, role] of [
      ["pemilik@test.local", MerchantRole.OWNER],
      ["manajer@test.local", MerchantRole.MANAGER],
      ["staf@test.local", MerchantRole.STAFF],
    ] as const) {
      await seedUser({ email });
      await addMember(email, role);
    }
    ownerToken = await tokenOf("pemilik@test.local");
    managerToken = await tokenOf("manajer@test.local");
    staffToken = await tokenOf("staf@test.local");
  });

  it("tanpa token -> 401", async () => {
    const res = await request(app).get(url());
    expect(res.status).toBe(401);
  });

  it("OWNER melihat kontak lengkap dan hitungan status", async () => {
    await seedCustomer({ fullName: "Budi Santoso", notes: "Suka kopi" });
    await seedCustomer({ status: MerchantCustomerStatus.BLOCKED });
    const res = await request(app).get(url()).set(bearer(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    expect(res.body.counts).toEqual({ total: 2, active: 1, blocked: 1 });
    const budi = res.body.data.find(
      (c: { name: string }) => c.name === "Budi Santoso",
    );
    expect(budi).toMatchObject({
      email: expect.stringContaining("@test.local"),
      phone: expect.stringMatching(/^\+62812/),
      notes: "Suka kopi",
      status: "ACTIVE",
    });
  });

  it("STAFF melihat nama dan status tanpa kontak atau catatan", async () => {
    await seedCustomer({ fullName: "Siti Aminah", notes: "Internal" });
    const res = await request(app).get(url()).set(bearer(staffToken));
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({
      name: "Siti Aminah",
      status: "ACTIVE",
      email: null,
      phone: null,
      fullName: null,
      birthDate: null,
      notes: null,
    });
  });

  it("filter status dan cari nama atau HP", async () => {
    const a = await seedCustomer({ fullName: "Andi Wijaya" });
    await seedCustomer({
      fullName: "Budi Blokir",
      status: MerchantCustomerStatus.BLOCKED,
    });
    const blocked = await request(app)
      .get(url("?status=BLOCKED"))
      .set(bearer(ownerToken));
    expect(blocked.status).toBe(200);
    expect(blocked.body.data).toHaveLength(1);
    expect(blocked.body.data[0].name).toBe("Budi Blokir");

    const byName = await request(app)
      .get(url("?search=Andi"))
      .set(bearer(ownerToken));
    expect(byName.body.data).toHaveLength(1);
    expect(byName.body.data[0].id).toBe(a.customer.publicId);

    const byPhone = await request(app)
      .get(url(`?search=${encodeURIComponent(a.customer.phone)}`))
      .set(bearer(ownerToken));
    expect(byPhone.body.data).toHaveLength(1);
  });

  it("STAFF tidak boleh memblokir -> 403", async () => {
    const { customer } = await seedCustomer();
    const res = await request(app)
      .patch(url(`/${customer.publicId}`))
      .send({ status: "BLOCKED" })
      .set(bearer(staffToken));
    expect(res.status).toBe(403);
  });

  it("OWNER memblokir dan membuka blokir, catatan tersimpan", async () => {
    const { customer, membership } = await seedCustomer();
    const block = await request(app)
      .patch(url(`/${customer.publicId}`))
      .send({ status: "BLOCKED", notes: "Menyalahgunakan stempel" })
      .set(bearer(ownerToken));
    expect(block.status).toBe(200);
    expect(block.body.status).toBe("BLOCKED");
    expect(block.body.notes).toBe("Menyalahgunakan stempel");
    const db = await prisma.merchantCustomer.findUniqueOrThrow({
      where: { id: membership.id },
    });
    expect(db.status).toBe(MerchantCustomerStatus.BLOCKED);

    const unblock = await request(app)
      .patch(url(`/${customer.publicId}`))
      .send({ status: "ACTIVE" })
      .set(bearer(ownerToken));
    expect(unblock.status).toBe(200);
    expect(unblock.body.status).toBe("ACTIVE");
    // Catatan tidak ikut berubah bila tidak dikirim.
    expect(unblock.body.notes).toBe("Menyalahgunakan stempel");
  });

  it("MANAGER boleh memblokir", async () => {
    const { customer } = await seedCustomer();
    const res = await request(app)
      .patch(url(`/${customer.publicId}`))
      .send({ status: "BLOCKED" })
      .set(bearer(managerToken));
    expect(res.status).toBe(200);
  });

  it("pelanggan merchant lain tidak terlihat -> 404", async () => {
    const other = await prisma.merchant.create({
      data: {
        slug: `lain-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Lain" }] },
        outlets: { create: [{ name: "Pusat" }] },
      },
    });
    const customer = await prisma.customer.create({
      data: {
        email: `lain${Date.now()}@test.local`,
        phone: `+62813${Date.now().toString().slice(-8)}`,
        fullName: "Pelanggan Lain",
      },
    });
    await prisma.merchantCustomer.create({
      data: { merchantId: other.id, customerId: customer.id },
    });

    const detail = await request(app)
      .get(url(`/${customer.publicId}`))
      .set(bearer(ownerToken));
    expect(detail.status).toBe(404);
    const patch = await request(app)
      .patch(url(`/${customer.publicId}`))
      .send({ status: "BLOCKED" })
      .set(bearer(ownerToken));
    expect(patch.status).toBe(404);
  });

  it("detail mengikuti penyaringan kontak per peran", async () => {
    const { customer } = await seedCustomer({ fullName: "Dewi Lestari" });
    const owner = await request(app)
      .get(url(`/${customer.publicId}`))
      .set(bearer(ownerToken));
    expect(owner.status).toBe(200);
    expect(owner.body.email).toBe(customer.email);

    const staff = await request(app)
      .get(url(`/${customer.publicId}`))
      .set(bearer(staffToken));
    expect(staff.status).toBe(200);
    expect(staff.body.email).toBeNull();
    expect(staff.body.phone).toBeNull();
  });
});
