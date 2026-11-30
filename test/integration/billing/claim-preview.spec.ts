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

// Buat merchant di dashboard: kode klaim diverifikasi bersama email pemilik dulu
// (POST /orders/claim-preview), tanpa memakai kode.
describe("Pratinjau kode klaim (dashboard)", () => {
  const { app } = new App();
  installMailSpy();

  let admin: Record<string, string>;
  let planId: number;

  beforeEach(async () => {
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "pembeli@example.com" });
    admin = bearer(
      (await loginFull(app, "admin@example.com")).body.accessToken as string,
    );
    planId = (
      await prisma.plan.create({
        data: { code: "PRO", name: "Pro", rank: 2, limits: { outlets: 5 } },
      })
    ).id;
  });

  const preview = (claimCode: string, email: string, headers = admin) =>
    request(app)
      .post(`${API}/orders/claim-preview`)
      .set(headers)
      .send({ claimCode, email });

  it("kode + email calon pemilik cocok: rincian plan dan status pemilik", async () => {
    const o = await seedOrder({
      planId,
      beneficiaryEmail: "calon@example.com",
    });
    const res = await preview(o.claimCode!, "Calon@Example.com");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      publicId: o.publicId,
      plan: { code: "PRO" },
      ownerEmail: "calon@example.com",
      owner: { exists: false },
      freePlanUsed: false,
    });
    expect(Array.isArray(res.body.benefits)).toBe(true);
  });

  it("Order buatan admin: email admin pembuatnya ditolak, hanya email calon pemilik", async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@example.com" },
    });
    const o = await seedOrder({
      planId,
      userId: adminUser.id,
      beneficiaryEmail: "calon@example.com",
    });
    expect((await preview(o.claimCode!, "admin@example.com")).status).toBe(409);
    expect((await preview(o.claimCode!, "calon@example.com")).status).toBe(200);
  });

  it("Order biasa: email akun pembeli yang cocok, email lain ditolak sama seperti kode salah", async () => {
    const buyer = await prisma.user.findUniqueOrThrow({
      where: { email: "pembeli@example.com" },
    });
    const o = await seedOrder({ planId, userId: buyer.id });
    const ok = await preview(o.claimCode!, "pembeli@example.com");
    expect(ok.status).toBe(200);
    expect(ok.body.owner).toMatchObject({ exists: true, active: true });

    const wrongEmail = await preview(o.claimCode!, "orang-lain@example.com");
    const wrongCode = await preview("AAAA-BBBB-CCCC", "pembeli@example.com");
    expect(wrongEmail.status).toBe(409);
    expect(wrongCode.status).toBe(409);
    expect(wrongEmail.body.message).toBe(wrongCode.body.message);
  });

  it("kode yang sudah dipakai ditolak; bukan staf 403", async () => {
    const m = await prisma.merchant.create({ data: { slug: "sudah-ada" } });
    const used = await seedOrder({
      planId,
      beneficiaryEmail: "calon@example.com",
      merchantId: m.id,
    });
    expect((await preview(used.claimCode!, "calon@example.com")).status).toBe(
      409,
    );

    const user = bearer(
      (await loginFull(app, "pembeli@example.com")).body.accessToken as string,
    );
    const fresh = await seedOrder({
      planId,
      beneficiaryEmail: "calon@example.com",
    });
    expect(
      (await preview(fresh.claimCode!, "calon@example.com", user)).status,
    ).toBe(403);
  });
});
