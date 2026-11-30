import request from "supertest";
import App from "../../../src/app";
import { Role } from "../../../src/generated/prisma/client";
import prisma from "../../../src/prisma";
import { API, bearer, installMailSpy, loginFull, seedUser } from "../helpers";

// Diskon = master CRUD; penerapannya lewat PlanPrice.discountId (PATCH /discounts/:id/targets,
// hanya SUPERADMIN). Yang tayang di GET /plans: harga akhir, harga normal, dan keterangan diskon.
describe("Diskon pada harga paket", () => {
  const { app } = new App();
  installMailSpy();

  const price: Record<string, number> = {};

  const tokenOf = async (email: string) => {
    const res = await loginFull(app, email);
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  };
  const asAdmin = async () => bearer(await tokenOf("admin@example.com"));
  const asSuper = async () => bearer(await tokenOf("super@example.com"));

  const makeDiscount = async (
    body: Record<string, unknown> = {},
    name = "Diskon Awal Tahun",
  ) => {
    const res = await request(app)
      .post(`${API}/discounts`)
      .set(await asAdmin())
      .send({
        type: "PERCENT",
        value: 20,
        translations: [{ locale: "id", name }],
        ...body,
      });
    expect(res.status).toBe(201);
    return res.body as { id: number };
  };
  const targets = async (id: number, body: object) =>
    request(app)
      .patch(`${API}/discounts/${id}/targets`)
      .set(await asSuper())
      .send(body);
  const publicPrice = async (code: string, months: number) => {
    const res = await request(app).get(`${API}/plans`);
    const plan = res.body.find((p: { code: string }) => p.code === code);
    return plan.prices.find(
      (x: { intervalMonths: number }) => x.intervalMonths === months,
    );
  };

  beforeEach(async () => {
    const mk = async (code: string, rank: number, amounts: number[]) => {
      const plan = await prisma.plan.create({
        data: {
          code,
          name: code,
          rank,
          sortOrder: rank,
          limits: {},
          prices: {
            create: amounts.map((a, i) => ({
              intervalMonths: i === 0 ? 1 : 6,
              amount: a,
            })),
          },
        },
        include: { prices: true },
      });
      for (const p of plan.prices) price[`${code}${p.intervalMonths}`] = p.id;
    };
    await mk("FREE", 0, [0]);
    await mk("STARTER", 1, [129000, 774000]);
    await mk("PRO", 2, [199000, 1194000]);
    await seedUser({ email: "admin@example.com", role: Role.ADMIN });
    await seedUser({ email: "super@example.com", role: Role.SUPERADMIN });
    await seedUser({ email: "biasa@example.com" });
  });

  it("hanya SUPERADMIN yang memasang; tanpa token 401, ADMIN dan USER 403", async () => {
    const d = await makeDiscount();
    expect(
      (
        await request(app)
          .patch(`${API}/discounts/${d.id}/targets`)
          .send({ attach: [price.STARTER6] })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .patch(`${API}/discounts/${d.id}/targets`)
          .set(await asAdmin())
          .send({ attach: [price.STARTER6] })
      ).status,
    ).toBe(403);
    const user = bearer(await tokenOf("biasa@example.com"));
    expect(
      (
        await request(app)
          .patch(`${API}/discounts/${d.id}/targets`)
          .set(user)
          .send({ attach: [price.STARTER6] })
      ).status,
    ).toBe(403);
  });

  it("dipasang di harga: tayang di GET /plans dengan harga akhir dan harga normal", async () => {
    const d = await makeDiscount();
    const res = await targets(d.id, {
      attach: [price.STARTER6, price.PRO6],
    });
    expect(res.status).toBe(200);
    expect(
      res.body.targets.map((t: { planCode: string }) => t.planCode),
    ).toEqual(["STARTER", "PRO"]);

    expect(await publicPrice("STARTER", 6)).toMatchObject({
      amount: 619200,
      listAmount: 774000,
      discount: { name: "Diskon Awal Tahun", type: "PERCENT", value: 20 },
    });
    // harga lain tak tersentuh
    expect(await publicPrice("STARTER", 1)).toMatchObject({
      amount: 129000,
      listAmount: null,
      discount: null,
    });
  });

  it("FIXED memotong nominal; PERCENT dibatasi maxAmount", async () => {
    const fixed = await makeDiscount({ type: "FIXED", value: 50000 });
    await targets(fixed.id, { attach: [price.STARTER6] });
    expect((await publicPrice("STARTER", 6)).amount).toBe(724000);

    const capped = await makeDiscount(
      { value: 50, maxAmount: 100000 },
      "Diskon besar",
    );
    await targets(capped.id, { attach: [price.PRO6] });
    expect((await publicPrice("PRO", 6)).amount).toBe(1094000);
  });

  it("tayang hanya saat berjalan: mati, belum mulai, dan sudah berakhir memakai harga normal", async () => {
    const off = await makeDiscount({ isActive: false });
    await targets(off.id, { attach: [price.STARTER6] });
    expect((await publicPrice("STARTER", 6)).discount).toBeNull();

    const later = await makeDiscount(
      { startsAt: new Date(Date.now() + 86_400_000).toISOString() },
      "Nanti",
    );
    await targets(later.id, { attach: [price.PRO6], replace: true });
    expect((await publicPrice("PRO", 6)).listAmount).toBeNull();

    const ended = await makeDiscount(
      {
        startsAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        endsAt: new Date(Date.now() - 86_400_000).toISOString(),
      },
      "Lewat",
    );
    await targets(ended.id, { attach: [price.PRO1] });
    expect((await publicPrice("PRO", 1)).discount).toBeNull();
    // keterkaitan tetap ada
    expect(
      await prisma.planPrice.count({ where: { discountId: ended.id } }),
    ).toBe(1);
  });

  it("harga yang sudah memakai diskon lain: 409 sampai replace", async () => {
    const a = await makeDiscount({}, "A");
    const b = await makeDiscount({ value: 30 }, "B");
    await targets(a.id, { attach: [price.STARTER6] });

    const conflict = await targets(b.id, { attach: [price.STARTER6] });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("promotion.priceHasDiscount");
    expect(conflict.body.message).toContain("A");
    expect((await publicPrice("STARTER", 6)).discount.name).toBe("A");

    const ok = await targets(b.id, { attach: [price.STARTER6], replace: true });
    expect(ok.status).toBe(200);
    expect((await publicPrice("STARTER", 6)).discount.name).toBe("B");
  });

  it("harga gratis ditolak; harga tak dikenal 404; pasang dan lepas sekaligus 400", async () => {
    const d = await makeDiscount();
    expect((await targets(d.id, { attach: [price.FREE1] })).status).toBe(400);
    expect((await targets(d.id, { attach: [999999] })).status).toBe(404);
    expect(
      (
        await targets(d.id, {
          attach: [price.STARTER6],
          detach: [price.STARTER6],
        })
      ).status,
    ).toBe(400);
  });

  it("lepas: harga kembali normal; harga milik diskon lain tidak ikut terlepas", async () => {
    const a = await makeDiscount({}, "A");
    const b = await makeDiscount({}, "B");
    await targets(a.id, { attach: [price.STARTER6] });
    await targets(b.id, { attach: [price.PRO6] });

    await targets(a.id, { detach: [price.STARTER6, price.PRO6] });
    expect((await publicPrice("STARTER", 6)).discount).toBeNull();
    expect((await publicPrice("PRO", 6)).discount.name).toBe("B");
  });

  it("hapus diskon ditolak selama terpasang; boleh setelah dilepas", async () => {
    const d = await makeDiscount();
    await targets(d.id, { attach: [price.STARTER6] });
    const auth = await asAdmin();
    const blocked = await request(app)
      .delete(`${API}/discounts/${d.id}`)
      .set(auth);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe("promotion.discountInUse");

    await targets(d.id, { detach: [price.STARTER6] });
    expect(
      (await request(app).delete(`${API}/discounts/${d.id}`).set(auth)).status,
    ).toBe(200);
  });

  it("PATCH harga paket mempertahankan diskon; harga 0 atau periode dihapus melepasnya", async () => {
    const d = await makeDiscount();
    await targets(d.id, { attach: [price.STARTER6] });
    const sup = bearer(await tokenOf("super@example.com"));
    const starter = await prisma.plan.findFirstOrThrow({
      where: { code: "STARTER" },
    });
    const patch = (prices: object[]) =>
      request(app)
        .patch(`${API}/plans/manage/${starter.id}/prices`)
        .set(sup)
        .send({ prices });

    const kept = await patch([
      { intervalMonths: 1, amount: 129000 },
      { intervalMonths: 6, amount: 800000 },
    ]);
    expect(kept.status).toBe(200);
    const six = kept.body.prices.find(
      (p: { intervalMonths: number }) => p.intervalMonths === 6,
    );
    expect(six.amount).toBe(800000);
    expect(six.discount).toMatchObject({ id: d.id, state: "RUNNING" });

    await patch([{ intervalMonths: 1, amount: 129000 }]);
    expect(await prisma.planPrice.count({ where: { discountId: d.id } })).toBe(
      0,
    );
  });

  it("jenis sasaran: bawaan PLAN, bisa difilter, nilai tak dikenal 400, tidak bisa diubah", async () => {
    const d = await makeDiscount();
    const got = await request(app)
      .get(`${API}/discounts/${d.id}`)
      .set(await asAdmin());
    expect(got.body.target).toBe("PLAN");

    const list = await request(app)
      .get(`${API}/discounts?target=PLAN`)
      .set(await asAdmin());
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const bad = await request(app)
      .post(`${API}/discounts`)
      .set(await asAdmin())
      .send({
        target: "PRODUCT",
        type: "PERCENT",
        value: 10,
        translations: [{ locale: "id", name: "X" }],
      });
    expect(bad.status).toBe(400);

    const change = await request(app)
      .patch(`${API}/discounts/${d.id}`)
      .set(await asAdmin())
      .send({ target: "PLAN" });
    expect(change.status).toBe(400);
  });
});
