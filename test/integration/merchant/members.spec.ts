import request from "supertest";
import App from "../../../src/app";
import {
  MerchantRole,
  Role,
  UserStatus,
} from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import {
  API,
  bearer,
  installMailSpy,
  loginFull,
  mailbox,
  seedFreePlan,
  seedUser,
} from "../helpers";

// Anggota merchant dikelola dari konsol: /merchants/mine/:slug/members.
// Izin: platform, OWNER, dan MANAGER (hanya STAFF); STAFF ditolak.
describe("Anggota merchant", () => {
  const { app } = new App();
  installMailSpy();

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };

  let merchant: { id: number; slug: string };
  let outletId: number;
  let ownerEmail: string;
  let ownerToken: string;

  const addMember = async (
    email: string,
    role: MerchantRole,
    outlet: number | null = null,
  ) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.merchantMember.create({
      data: {
        userId: u.id,
        merchantId: merchant.id,
        outletId: outlet,
        role,
      },
    });
  };

  const url = (path = "") =>
    `${API}/merchants/mine/${merchant.slug}/members${path}`;
  const invUrl = (path = "") =>
    `${API}/merchants/mine/${merchant.slug}/invitations${path}`;
  const add = (over: object = {}) =>
    request(app)
      .post(invUrl())
      .send({ role: MerchantRole.STAFF, ...over });
  /** Token dari tautan di email undangan terakhir. */
  const lastToken = () => {
    const call = mailbox.calls.filter((c) => c.template === "invitation").pop();
    expect(call).toBeDefined();
    return String(call!.ctx.acceptUrl).split("/invite/")[1];
  };
  const pub = (token: string, path = "") =>
    `${API}/merchants/invitations/${token}${path}`;

  beforeEach(async () => {
    await seedFreePlan({ outlets: 1, staff: 3, customers: 20 });
    const m = await prisma.merchant.create({
      data: {
        slug: `anggota-${Date.now()}`,
        translations: { create: [{ locale: "id", name: "Toko Anggota" }] },
        outlets: { create: [{ name: "Pusat" }] },
      },
      include: { outlets: true },
    });
    merchant = m;
    outletId = m.outlets[0].id;

    ownerEmail = "pemilik@test.local";
    const owner = await seedUser({ email: ownerEmail });
    await prisma.merchantMember.create({
      data: {
        userId: owner.id,
        merchantId: merchant.id,
        outletId: null,
        role: MerchantRole.OWNER,
      },
    });
    ownerToken = await tokenOf(ownerEmail);
  });

  it("tanpa token -> 401", async () => {
    const res = await request(app).get(url());
    expect(res.status).toBe(401);
  });

  it("STAFF tidak boleh membuka daftar anggota -> 403", async () => {
    await seedUser({ email: "staf@test.local" });
    await addMember("staf@test.local", MerchantRole.STAFF);
    const token = await tokenOf("staf@test.local");
    const res = await request(app).get(url()).set(bearer(token));
    expect(res.status).toBe(403);
  });

  it("OWNER melihat anggota beserta kuota staf", async () => {
    await seedUser({ email: "staf@test.local" });
    await addMember("staf@test.local", MerchantRole.STAFF);
    const res = await request(app).get(url()).set(bearer(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toMatchObject({
      role: expect.any(String),
      user: { email: expect.any(String) },
    });
    expect(res.body.staff).toEqual({ plan: "Free", limit: 3, used: 2 });
    expect(res.body.meta.total).toBe(2);
  });

  it("undang lewat email: email terkirim, tampil Menunggu, duplikat 409", async () => {
    await seedUser({ email: "baru@test.local", fullName: "Orang Baru" });
    const first = await add({
      email: "Baru@Test.local",
      outletId,
      note: "Selamat bergabung",
    }).set(bearer(ownerToken));
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      email: "baru@test.local",
      role: MerchantRole.STAFF,
      outlet: { id: outletId, name: "Pusat" },
      note: "Selamat bergabung",
    });
    const mail = mailbox.calls.find((c) => c.template === "invitation");
    expect(mail?.to).toBe("baru@test.local");
    expect(mail?.ctx.merchantName).toBe("Toko Anggota");

    // Sudah punya akun pun belum jadi anggota sampai menerima.
    const list = await request(app).get(url()).set(bearer(ownerToken));
    expect(list.body.data).toHaveLength(1);
    expect(list.body.invitations).toHaveLength(1);
    expect(list.body.staff.used).toBe(2);

    const again = await add({ email: "baru@test.local", outletId }).set(
      bearer(ownerToken),
    );
    expect(again.status).toBe(409);
  });

  it("email tanpa akun tetap bisa diundang; anggota yang sudah ada 409", async () => {
    const res = await add({ email: "tidak-ada@test.local" }).set(
      bearer(ownerToken),
    );
    expect(res.status).toBe(201);

    const self = await add({ email: ownerEmail, role: MerchantRole.OWNER }).set(
      bearer(ownerToken),
    );
    expect(self.status).toBe(409);
    expect(self.body.message).toMatch(/sudah jadi anggota/i);
  });

  it("terima lewat tautan: wajib login dengan email yang diundang", async () => {
    await seedUser({ email: "staf@test.local" });
    await seedUser({ email: "lain@test.local" });
    expect(
      (
        await add({ email: "staf@test.local", outletId }).set(
          bearer(ownerToken),
        )
      ).status,
    ).toBe(201);
    const token = lastToken();

    const preview = await request(app).get(pub(token));
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      email: "staf@test.local",
      role: MerchantRole.STAFF,
      status: "PENDING",
      merchant: { slug: merchant.slug, name: "Toko Anggota" },
      outlet: { name: "Pusat" },
    });

    expect((await request(app).post(pub(token, "/accept"))).status).toBe(401);
    const wrong = await request(app)
      .post(pub(token, "/accept"))
      .set(bearer(await tokenOf("lain@test.local")));
    expect(wrong.status).toBe(403);

    const ok = await request(app)
      .post(pub(token, "/accept"))
      .set(bearer(await tokenOf("staf@test.local")));
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ slug: merchant.slug });

    const list = await request(app).get(url()).set(bearer(ownerToken));
    expect(list.body.data).toHaveLength(2);
    expect(list.body.invitations).toHaveLength(0);
    expect(list.body.staff.used).toBe(2);

    expect((await request(app).get(pub(token))).body.status).toBe("ACCEPTED");
    const twice = await request(app)
      .post(pub(token, "/accept"))
      .set(bearer(await tokenOf("staf@test.local")));
    expect(twice.status).toBe(409);
  });

  it("tolak tanpa login dan batalkan mengembalikan slot", async () => {
    await add({ email: "a@test.local", outletId }).set(bearer(ownerToken));
    const tokenA = lastToken();
    const b = await add({ email: "b@test.local", outletId }).set(
      bearer(ownerToken),
    );
    const tokenB = lastToken();

    const declined = await request(app).post(pub(tokenA, "/decline"));
    expect(declined.status).toBe(200);
    expect((await request(app).get(pub(tokenA))).body.status).toBe("DECLINED");

    const canceled = await request(app)
      .delete(invUrl(`/${b.body.id}`))
      .set(bearer(ownerToken));
    expect(canceled.status).toBe(200);
    expect((await request(app).get(pub(tokenB))).body.status).toBe("CANCELED");

    const list = await request(app).get(url()).set(bearer(ownerToken));
    expect(list.body.invitations).toHaveLength(0);
    expect(list.body.staff.used).toBe(1);
  });

  it("kirim ulang: jeda 1 menit, token lama mati", async () => {
    const inv = await add({ email: "c@test.local", outletId }).set(
      bearer(ownerToken),
    );
    const oldToken = lastToken();
    const soon = await request(app)
      .post(invUrl(`/${inv.body.id}/resend`))
      .set(bearer(ownerToken));
    expect(soon.status).toBe(429);

    await prisma.merchantInvitation.update({
      where: { id: inv.body.id },
      data: { lastSentAt: new Date(Date.now() - 2 * 60 * 1000) },
    });
    const again = await request(app)
      .post(invUrl(`/${inv.body.id}/resend`))
      .set(bearer(ownerToken));
    expect(again.status).toBe(200);
    expect(again.body.sendCount).toBe(2);
    const newToken = lastToken();
    expect(newToken).not.toBe(oldToken);
    expect((await request(app).get(pub(oldToken))).status).toBe(404);
    expect((await request(app).get(pub(newToken))).body.status).toBe("PENDING");
  });

  it("undangan kedaluwarsa tidak memegang slot dan tidak bisa diterima", async () => {
    await seedUser({ email: "d@test.local" });
    const inv = await add({ email: "d@test.local", outletId }).set(
      bearer(ownerToken),
    );
    const token = lastToken();
    await prisma.merchantInvitation.update({
      where: { id: inv.body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await request(app).get(pub(token))).body.status).toBe("EXPIRED");
    const accept = await request(app)
      .post(pub(token, "/accept"))
      .set(bearer(await tokenOf("d@test.local")));
    expect(accept.status).toBe(409);
    const list = await request(app).get(url()).set(bearer(ownerToken));
    expect(list.body.staff.used).toBe(1);
  });

  it("MANAGER hanya boleh menambah STAFF dan hanya di outletnya", async () => {
    await seedUser({ email: "manajer@test.local" });
    await addMember("manajer@test.local", MerchantRole.MANAGER, outletId);
    const token = await tokenOf("manajer@test.local");

    const staff = await seedUser({ email: "staf-baru@test.local" });
    expect(staff.status).toBe(UserStatus.ACTIVE);
    const ok = await add({
      email: "staf-baru@test.local",
      outletId,
    }).set(bearer(token));
    expect(ok.status).toBe(201);

    const asManager = await add({
      email: "staf-baru@test.local",
      role: MerchantRole.MANAGER,
      outletId,
    }).set(bearer(token));
    expect(asManager.status).toBe(403);

    const wholeBusiness = await add({
      email: "staf-baru@test.local",
    }).set(bearer(token));
    expect(wholeBusiness.status).toBe(403);

    const other = await prisma.outlet.create({
      data: { merchantId: merchant.id, name: "Cabang Dua" },
    });
    const elsewhere = await add({
      email: "staf-baru@test.local",
      outletId: other.id,
    }).set(bearer(token));
    expect(elsewhere.status).toBe(404);
  });

  it("batas staf plan dihitung per orang, bukan per keanggotaan", async () => {
    await prisma.plan.update({
      where: { code: "FREE" },
      data: { limits: { outlets: 1, staff: 2, customers: 20 } },
    });
    await seedUser({ email: "satu@test.local" });
    await seedUser({ email: "dua@test.local" });

    const first = await add({ email: "satu@test.local", outletId }).set(
      bearer(ownerToken),
    );
    expect(first.status).toBe(201);
    // Orang yang sama di outlet lain tidak memakan slot baru.
    const other = await prisma.outlet.create({
      data: { merchantId: merchant.id, name: "Cabang Dua" },
    });
    const sameMan = await add({
      email: "satu@test.local",
      outletId: other.id,
    }).set(bearer(ownerToken));
    expect(sameMan.status).toBe(201);
    const second = await add({ email: "dua@test.local", outletId }).set(
      bearer(ownerToken),
    );
    expect(second.status).toBe(403);
    expect(second.body.message).toMatch(/Batas staf/i);
  });

  it("OWNER ikut dihitung: limit 1 = hanya pemilik", async () => {
    await prisma.plan.update({
      where: { code: "FREE" },
      data: { limits: { outlets: 1, staff: 1, customers: 20 } },
    });
    await seedUser({ email: "satu@test.local" });
    const res = await add({ email: "satu@test.local", outletId }).set(
      bearer(ownerToken),
    );
    expect(res.status).toBe(403);
    const list = await request(app).get(url()).set(bearer(ownerToken));
    expect(list.body.staff).toEqual({ plan: "Free", limit: 1, used: 1 });
  });

  it("OWNER seluruh bisnis terakhir tidak boleh dicabut atau diturunkan", async () => {
    const ownerRow = await prisma.merchantMember.findFirstOrThrow({
      where: { merchantId: merchant.id, role: MerchantRole.OWNER },
    });
    const del = await request(app)
      .delete(url(`/${ownerRow.id}`))
      .set(bearer(ownerToken));
    expect(del.status).toBe(409);

    const patch = await request(app)
      .patch(url(`/${ownerRow.id}`))
      .send({ role: MerchantRole.MANAGER })
      .set(bearer(ownerToken));
    expect(patch.status).toBe(409);

    // OWNER kedua membuat yang lama boleh dicabut.
    await seedUser({ email: "pemilik2@test.local" });
    const second = await add({
      email: "pemilik2@test.local",
      role: MerchantRole.OWNER,
    }).set(bearer(ownerToken));
    expect(second.status).toBe(201);
    const accepted = await request(app)
      .post(pub(lastToken(), "/accept"))
      .set(bearer(await tokenOf("pemilik2@test.local")));
    expect(accepted.status).toBe(200);
    const del2 = await request(app)
      .delete(url(`/${ownerRow.id}`))
      .set(bearer(ownerToken));
    expect(del2.status).toBe(200);
    expect(del2.body).toEqual({ id: ownerRow.id });
  });

  it("ubah peran anggota STAFF menjadi MANAGER oleh OWNER", async () => {
    await seedUser({ email: "naik@test.local" });
    await addMember("naik@test.local", MerchantRole.STAFF, outletId);
    const row = await prisma.merchantMember.findFirstOrThrow({
      where: { merchantId: merchant.id, role: MerchantRole.STAFF },
    });
    const res = await request(app)
      .patch(url(`/${row.id}`))
      .send({ role: MerchantRole.MANAGER })
      .set(bearer(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.role).toBe(MerchantRole.MANAGER);
  });

  it("ADMIN platform boleh melihat dan mengelola semua merchant", async () => {
    const admin = await seedUser({
      email: "admin@test.local",
      role: Role.ADMIN,
    });
    expect(admin.status).toBe(UserStatus.ACTIVE);
    const token = await tokenOf("admin@test.local");
    const res = await request(app).get(url()).set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);
  });
});
