import request from "supertest";
import App from "../../../src/app";
import { Role, UserStatus } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  seedFreePlan,
  seedOrder,
  seedUser,
} from "../helpers";
import { acceptInvitations } from "../../../src/modules/merchant/merchant-invitation";

// Akses ke merchant: pengurus platform (ADMIN, SUPERADMIN) membuka semua merchant
// tanpa MerchantMember; pengguna lain hanya merchant yang ia punya keanggotaannya,
// dengan peran tertinggi dan outlet yang boleh ia lihat.
describe("Akses merchant", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  let merchantA: { id: number; slug: string };
  let merchantB: { id: number; slug: string };
  let outletA1: number;
  let outletA2: number;

  beforeEach(async () => {
    await seedFreePlan();
    const stamp = Date.now();
    const a = await prisma.merchant.create({
      data: {
        slug: `akses-a-${stamp}`,
        translations: { create: [{ locale: "id", name: "Toko A" }] },
        outlets: { create: [{ name: "A Pusat" }, { name: "A Utara" }] },
      },
      include: { outlets: { orderBy: { id: "asc" } } },
    });
    const b = await prisma.merchant.create({
      data: {
        slug: `akses-b-${stamp}`,
        translations: { create: [{ locale: "id", name: "Toko B" }] },
        outlets: { create: [{ name: "B Pusat" }] },
      },
    });
    merchantA = a;
    merchantB = b;
    outletA1 = a.outlets[0].id;
    outletA2 = a.outlets[1].id;
  });

  it("tanpa token -> 401", async () => {
    expect((await request(app).get(`${API}/merchants/mine`)).status).toBe(401);
  });

  it("pemilik (outlet kosong = seluruh bisnis): peran OWNER dan semua outlet", async () => {
    const owner = await seedUser({ email: "owner@example.com" });
    await prisma.merchantMember.create({
      data: { userId: owner.id, merchantId: merchantA.id, role: "OWNER" },
    });
    const res = await request(app)
      .get(`${API}/merchants/mine`)
      .set(bearer(await tokenOf("owner@example.com")));

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: merchantA.id,
      slug: merchantA.slug,
      name: "Toko A",
      access: { kind: "MEMBER", role: "OWNER", allOutlets: true },
    });
    expect(res.body[0].outlets.map((o: { name: string }) => o.name)).toEqual([
      "A Pusat",
      "A Utara",
    ]);
  });

  it("staf dibatasi satu outlet: hanya outlet itu", async () => {
    const staff = await seedUser({ email: "staff@example.com" });
    await prisma.merchantMember.create({
      data: {
        userId: staff.id,
        merchantId: merchantA.id,
        outletId: outletA2,
        role: "STAFF",
      },
    });
    const res = await request(app)
      .get(`${API}/merchants/mine`)
      .set(bearer(await tokenOf("staff@example.com")));

    expect(res.body[0].access).toMatchObject({
      kind: "MEMBER",
      role: "STAFF",
      allOutlets: false,
    });
    expect(res.body[0].outlets).toEqual([{ id: outletA2, name: "A Utara" }]);
  });

  it("beberapa keanggotaan di satu merchant: peran tertinggi, outlet digabung", async () => {
    const mixed = await seedUser({ email: "mixed@example.com" });
    await prisma.merchantMember.createMany({
      data: [
        {
          userId: mixed.id,
          merchantId: merchantA.id,
          outletId: outletA1,
          role: "STAFF",
        },
        {
          userId: mixed.id,
          merchantId: merchantA.id,
          outletId: outletA2,
          role: "MANAGER",
        },
      ],
    });
    const res = await request(app)
      .get(`${API}/merchants/mine`)
      .set(bearer(await tokenOf("mixed@example.com")));

    expect(res.body[0].access).toMatchObject({
      role: "MANAGER",
      allOutlets: false,
    });
    expect(res.body[0].outlets.map((o: { id: number }) => o.id)).toEqual([
      outletA1,
      outletA2,
    ]);
  });

  it("pengguna tanpa keanggotaan: daftar kosong; /mine/:slug 403, slug tak dikenal 404", async () => {
    await seedUser({ email: "outsider@example.com" });
    const token = await tokenOf("outsider@example.com");

    const list = await request(app)
      .get(`${API}/merchants/mine`)
      .set(bearer(token));
    expect(list.body).toEqual([]);

    expect(
      (
        await request(app)
          .get(`${API}/merchants/mine/${merchantA.slug}`)
          .set(bearer(token))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`${API}/merchants/mine/tidak-ada-slug-ini`)
          .set(bearer(token))
      ).status,
    ).toBe(404);
  });

  it("/mine/:slug hanya untuk merchant miliknya: pemilik A boleh A, ditolak B", async () => {
    const owner = await seedUser({ email: "owner2@example.com" });
    await prisma.merchantMember.create({
      data: { userId: owner.id, merchantId: merchantA.id, role: "OWNER" },
    });
    const token = await tokenOf("owner2@example.com");

    const ok = await request(app)
      .get(`${API}/merchants/mine/${merchantA.slug}`)
      .set(bearer(token));
    expect(ok.status).toBe(200);
    expect(ok.body.slug).toBe(merchantA.slug);

    expect(
      (
        await request(app)
          .get(`${API}/merchants/mine/${merchantB.slug}`)
          .set(bearer(token))
      ).status,
    ).toBe(403);
  });

  it.each([Role.ADMIN, Role.SUPERADMIN])(
    "%s: semua merchant dan semua outlet tanpa keanggotaan (kind PLATFORM)",
    async (role) => {
      const email = `${role.toLowerCase()}-akses@example.com`;
      await seedUser({ email, role });
      const token = await tokenOf(email);

      const list = await request(app)
        .get(`${API}/merchants/mine`)
        .set(bearer(token));
      expect(list.status).toBe(200);
      const slugs = list.body.map((m: { slug: string }) => m.slug);
      expect(slugs).toEqual(
        expect.arrayContaining([merchantA.slug, merchantB.slug]),
      );
      for (const m of list.body) {
        expect(m.access).toMatchObject({ kind: "PLATFORM", allOutlets: true });
      }
      const a = list.body.find(
        (m: { slug: string }) => m.slug === merchantA.slug,
      );
      expect(a.outlets).toHaveLength(2);

      expect(
        (
          await request(app)
            .get(`${API}/merchants/mine/${merchantB.slug}`)
            .set(bearer(token))
        ).status,
      ).toBe(200);
    },
  );

  it("USER biasa tidak bisa memakai /manage (403)", async () => {
    await seedUser({ email: "biasa-kelola@example.com" });
    const res = await request(app)
      .get(`${API}/merchants/manage`)
      .set(bearer(await tokenOf("biasa-kelola@example.com")));
    expect(res.status).toBe(403);
  });

  describe("admin: buat merchant, pratinjau daftar dan detail", () => {
    // Wilayah memakai kode yang tidak mungkin ada di data seed asli.
    const place = async () =>
      prisma.subdistrict.create({
        data: {
          code: "9999999999999",
          name: "Kel Uji",
          district: {
            create: {
              code: "99999999",
              name: "Kec Uji",
              city: {
                create: {
                  code: "99999",
                  name: "Kota Uji",
                  type: "KOTA",
                  province: { create: { code: "99", name: "Prov Uji" } },
                },
              },
            },
          },
        },
      });

    afterEach(async () => {
      await prisma.outletAddress.deleteMany({
        where: { address: { subdistrict: { code: "9999999999999" } } },
      });
      await prisma.address.deleteMany({
        where: { subdistrict: { code: "9999999999999" } },
      });
      await prisma.subdistrict.deleteMany({ where: { code: "9999999999999" } });
      await prisma.district.deleteMany({ where: { code: "99999999" } });
      await prisma.city.deleteMany({ where: { code: "99999" } });
      await prisma.province.deleteMany({ where: { code: "99" } });
    });

    /** Order INITIAL lunas yang belum dipakai; mengembalikan kode klaimnya. */
    const paidClaim = async (over: { beneficiaryEmail?: string } = {}) => {
      const plan = await prisma.plan.findUniqueOrThrow({ where: { code: "FREE" } });
      const o = await seedOrder({
        planId: plan.id,
        intervalMonths: 0,
        subtotal: 0,
        total: 0,
        ...over,
      });
      return o.claimCode as string;
    };

    const createBody = (subdistrictId: number, over: object = {}) => ({
      slug: `dibuat-admin-${Date.now()}`,
      claimCode: "AAAA-AAAA-AAAA",
      translations: [{ locale: "id", name: "Dibuat Admin" }],
      ownerEmail: "pemilik-baru@example.com",
      outlet: {
        name: "Cabang Utama",
        address: {
          street: "Jl. Baru 9",
          subdistrictId,
          latitude: -6.9,
          longitude: 107.6,
        },
      },
      ...over,
    });

    it("ADMIN membuat merchant: satu transaksi Merchant, Outlet, Address, OWNER; lalu ubah dan hapus", async () => {
      const sub = await place();
      const owner = await seedUser({ email: "pemilik-baru@example.com" });
      await seedUser({ email: "admin-kelola@example.com", role: Role.ADMIN });
      const token = bearer(await tokenOf("admin-kelola@example.com"));

      const created = await request(app)
        .post(`${API}/merchants/manage`)
        .set(token)
        .send(createBody(sub.id, { claimCode: await paidClaim() }));
      expect(created.status).toBe(201);

      const row = await prisma.merchant.findUniqueOrThrow({
        where: { id: created.body.id },
        include: {
          outlets: {
            include: { outletAddress: { include: { address: true } } },
          },
          members: true,
        },
      });
      expect(row.outlets).toHaveLength(1);
      expect(row.outlets[0]).toMatchObject({
        name: "Cabang Utama",
        timezone: "Asia/Jakarta",
      });
      expect(row.outlets[0].outletAddress?.address).toMatchObject({
        street: "Jl. Baru 9",
        subdistrictId: sub.id,
      });
      expect(row.outlets[0].outletAddress?.notifyRadiusM).toBe(200);
      expect(row.members).toHaveLength(1);
      expect(row.members[0]).toMatchObject({
        userId: owner.id,
        role: "OWNER",
        outletId: null,
      });

      const patched = await request(app)
        .patch(`${API}/merchants/manage/${created.body.id}`)
        .set(token)
        .send({ isActive: false });
      expect(patched.status).toBe(200);

      const deleted = await request(app)
        .delete(`${API}/merchants/manage/${created.body.id}`)
        .set(token);
      expect(deleted.status).toBeLessThan(300);
    });

    it("kode klaim: salah, terpakai, atau belum lunas -> 409 sama; email tak cocok -> 409; tanpa kode -> 400", async () => {
      const sub = await place();
      await seedUser({ email: "admin-kelola@example.com", role: Role.ADMIN });
      await seedUser({ email: "pemilik-baru@example.com" });
      await seedUser({ email: "nonaktif@example.com", status: UserStatus.INACTIVE });
      const token = bearer(await tokenOf("admin-kelola@example.com"));
      const post = (body: object) =>
        request(app).post(`${API}/merchants/manage`).set(token).send(body);
      const slug = `gagal-${Date.now()}`;

      expect((await post(createBody(sub.id, { slug }))).status).toBe(409); // kode tidak ada
      const plan = await prisma.plan.findUniqueOrThrow({ where: { code: "FREE" } });
      const pending = await seedOrder({ planId: plan.id, status: "PENDING" });
      expect(pending.claimCode).toBeNull();
      const { claimCode: _omit, ...noCode } = createBody(sub.id, { slug });
      expect((await post(noCode)).status).toBe(400);

      const code = await paidClaim({ beneficiaryEmail: "orang-lain@example.com" });
      expect((await post(createBody(sub.id, { slug, claimCode: code }))).status).toBe(409);

      const ok = await paidClaim();
      expect(
        (await post(createBody(sub.id, { slug, claimCode: ok, ownerEmail: "nonaktif@example.com" }))).status,
      ).toBe(409);
      expect((await post(createBody(2_000_000_000, { slug, claimCode: ok }))).status).toBe(404);
      expect(await prisma.merchant.count({ where: { slug } })).toBe(0);

      const used = await post(createBody(sub.id, { slug, claimCode: ok }));
      expect(used.status).toBe(201);
      const again = await post(createBody(sub.id, { slug: `${slug}-2`, claimCode: ok }));
      expect(again.status).toBe(409);
      const order = await prisma.order.findFirstOrThrow({
        where: { claimCode: ok },
        include: { events: true },
      });
      expect(order.merchantId).toBe(used.body.id);
      expect(order.events.find((e) => e.eventType === "CLAIMED")?.payload).toMatchObject({ via: "ADMIN" });
    });

    it("pemilik belum punya akun: undangan OWNER, aktif saat akun dibuat", async () => {
      const sub = await place();
      await seedUser({ email: "admin-kelola@example.com", role: Role.ADMIN });
      const token = bearer(await tokenOf("admin-kelola@example.com"));
      const res = await request(app)
        .post(`${API}/merchants/manage`)
        .set(token)
        .send(createBody(sub.id, { claimCode: await paidClaim({ beneficiaryEmail: "baru@example.com" }), ownerEmail: "baru@example.com", invitationNote: "Selamat bergabung" }));
      expect(res.status).toBe(201);
      expect(await prisma.merchantMember.count({ where: { merchantId: res.body.id } })).toBe(0);
      const invite = await prisma.merchantInvitation.findFirstOrThrow({ where: { merchantId: res.body.id } });
      expect(invite).toMatchObject({
        email: "baru@example.com",
        status: "PENDING",
        role: "OWNER",
        note: "Selamat bergabung",
        respondedAt: null,
      });
      expect(invite.expiresAt.getTime()).toBeGreaterThan(Date.now());

      const user = await seedUser({ email: "baru@example.com" });
      await acceptInvitations(prisma as never, user);
      await acceptInvitations(prisma as never, user); // idempoten
      const members = await prisma.merchantMember.findMany({ where: { merchantId: res.body.id } });
      const accepted = await prisma.merchantInvitation.findFirstOrThrow({ where: { merchantId: res.body.id } });
      expect(accepted).toMatchObject({ status: "ACCEPTED", acceptedByUserId: user.id });
      expect(accepted.respondedAt).not.toBeNull();
      expect(members).toEqual([expect.objectContaining({ userId: user.id, role: "OWNER", outletId: null })]);
    });

    it("MerchantInvitation umum: undangan STAFF per cabang menjadi MerchantMember saat akun dibuat", async () => {
      const merchant = await prisma.merchant.create({
        data: {
          slug: `undang-${Date.now()}`,
          translations: { create: [{ locale: "id", name: "Undang" }] },
          outlets: { create: [{ name: "Pusat" }] },
        },
        include: { outlets: true },
      });
      await prisma.merchantInvitation.create({
        data: {
          merchantId: merchant.id,
          email: "staf-baru@example.com",
          role: "STAFF",
          outletId: merchant.outlets[0].id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
      // Undangan kedaluwarsa dan dibatalkan tidak boleh dipakai.
      await prisma.merchantInvitation.createMany({
        data: [
          { merchantId: merchant.id, email: "staf-baru@example.com", role: "MANAGER", expiresAt: new Date(Date.now() - 1000) },
          { merchantId: merchant.id, email: "staf-baru@example.com", role: "OWNER", status: "CANCELED", respondedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) },
        ],
      });
      const user = await seedUser({ email: "staf-baru@example.com" });
      await acceptInvitations(prisma as never, user);
      expect(await prisma.merchantMember.count({ where: { merchantId: merchant.id } })).toBe(1);
      const m = await prisma.merchantMember.findFirstOrThrow({ where: { merchantId: merchant.id } });
      expect(m).toMatchObject({ userId: user.id, role: "STAFF", outletId: merchant.outlets[0].id });
    });

    it("daftar memuat ringkasan; detail memuat outlet beralamat dan anggota", async () => {
      const sub = await place();
      await prisma.outletAddress.create({
        data: {
          outlet: { connect: { id: outletA1 } },
          address: {
            create: {
              street: "Jl. Uji 1",
              subdistrictId: sub.id,
              latitude: -6.2,
              longitude: 106.8,
            },
          },
        },
      });
      const owner = await seedUser({
        email: "pemilik-pratinjau@example.com",
        fullName: "Pemilik Pratinjau",
      });
      // Satu pengguna dengan dua keanggotaan dihitung sekali sebagai anggota.
      await prisma.merchantMember.createMany({
        data: [
          { merchantId: merchantA.id, userId: owner.id, role: "OWNER" },
          {
            merchantId: merchantA.id,
            userId: owner.id,
            role: "MANAGER",
            outletId: outletA2,
          },
        ],
      });
      await seedUser({
        email: "admin-pratinjau@example.com",
        role: Role.ADMIN,
      });
      const token = bearer(await tokenOf("admin-pratinjau@example.com"));

      const list = await request(app)
        .get(`${API}/merchants/manage`)
        .query({ search: merchantA.slug })
        .set(token);
      expect(list.status).toBe(200);
      const row = list.body.data.find(
        (m: { id: number }) => m.id === merchantA.id,
      );
      expect(row).toMatchObject({
        outletCount: 2,
        activeOutletCount: 2,
        addressedOutletCount: 1,
        cities: ["Kota Uji"],
        memberCount: 1,
        memberRoles: { OWNER: 1, MANAGER: 1, STAFF: 0 },
        ownerCount: 1,
        owners: [
          { name: "Pemilik Pratinjau", email: "pemilik-pratinjau@example.com" },
        ],
      });

      const detail = await request(app)
        .get(`${API}/merchants/manage/${merchantA.id}`)
        .set(token);
      expect(detail.status).toBe(200);
      expect(detail.body.outlets).toHaveLength(2);
      expect(detail.body.outlets[0]).toMatchObject({
        name: "A Pusat",
        address: {
          street: "Jl. Uji 1",
          city: "Kota Uji",
          province: "Prov Uji",
          latitude: -6.2,
        },
      });
      expect(detail.body.outlets[1].address).toBeNull();
      expect(detail.body.members).toHaveLength(2);
      expect(detail.body.members[0].user.email).toBe(
        "pemilik-pratinjau@example.com",
      );
    });
  });
});
