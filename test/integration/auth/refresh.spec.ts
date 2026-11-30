import request from "supertest";
import App from "../../../src/app";
import prisma from "../../../src/prisma";
import { API, installMailSpy, loginFull, MOBILE, seedUser } from "../helpers";

describe("Refresh token — rotasi, reuse detection, logout", () => {
  const { app } = new App();
  installMailSpy();

  const refresh = (token: string) =>
    request(app)
      .post(`${API}/auth/refresh-token`)
      .set(MOBILE)
      .send({ refreshToken: token });

  it("refresh → token baru; token lama ROTATED di family yang sama", async () => {
    await seedUser({ email: "r@example.com" });
    const first = await loginFull(app, "r@example.com");

    const res = await refresh(first.body.refreshToken);
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).not.toBe(first.body.refreshToken);

    const sessions = await prisma.session.findMany({
      where: { user: { email: "r@example.com" } },
      orderBy: { createdAt: "asc" },
    });
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({
      isRevoked: true,
      revokedReason: "ROTATED",
    });
    expect(sessions[1].familyId).toBe(sessions[0].familyId);
  });

  it("replay dalam jendela race → 409", async () => {
    await seedUser({ email: "race@example.com" });
    const first = await loginFull(app, "race@example.com");
    await refresh(first.body.refreshToken);
    expect((await refresh(first.body.refreshToken)).status).toBe(409);
  });

  it("reuse di luar jendela → 401, family dicabut, alert 1x, token sah ikut mati", async () => {
    await seedUser({ email: "reuse@example.com" });
    const first = await loginFull(app, "reuse@example.com");
    const second = await refresh(first.body.refreshToken);

    await prisma.session.updateMany({
      where: { user: { email: "reuse@example.com" }, isRevoked: false },
      data: { createdAt: new Date(Date.now() - 10 * 60 * 1000) },
    });

    expect((await refresh(first.body.refreshToken)).status).toBe(401);
    const sessions = await prisma.session.findMany({
      where: { user: { email: "reuse@example.com" } },
    });
    expect(sessions.every((s) => s.isRevoked)).toBe(true);
    expect(sessions.some((s) => s.revokedReason === "REUSE_DETECTED")).toBe(
      true,
    );
    expect((await refresh(second.body.refreshToken)).status).toBe(401);
  });

  it("logout → 401 untuk token itu, sesi lain tetap hidup", async () => {
    await seedUser({ email: "lo@example.com" });
    const tabA = await loginFull(app, "lo@example.com");
    const tabB = await loginFull(app, "lo@example.com");

    const logout = await request(app)
      .post(`${API}/auth/logout`)
      .set(MOBILE)
      .send({ refreshToken: tabA.body.refreshToken });
    expect(logout.status).toBe(200);
    expect((await refresh(tabA.body.refreshToken)).status).toBe(401);
    expect((await refresh(tabB.body.refreshToken)).status).toBe(200);
  });

  it("sessions: list, revoke satu, revoke others", async () => {
    await seedUser({ email: "sess@example.com" });
    const a = await loginFull(app, "sess@example.com");
    const b = await loginFull(app, "sess@example.com");
    const c = await loginFull(app, "sess@example.com");
    const auth = { Authorization: `Bearer ${a.body.accessToken}` };

    const list = await request(app).get(`${API}/auth/sessions`).set(auth);
    expect(list.body).toHaveLength(3);
    const current = list.body.find((s: any) => s.isCurrent);
    const other = list.body.find((s: any) => !s.isCurrent);

    expect(
      (
        await request(app)
          .delete(`${API}/auth/sessions/${current.id}`)
          .set(auth)
      ).status,
    ).toBe(400);
    expect(
      (await request(app).delete(`${API}/auth/sessions/${other.id}`).set(auth))
        .status,
    ).toBe(200);
    expect(
      (await request(app).delete(`${API}/auth/sessions/others`).set(auth))
        .status,
    ).toBe(200);

    expect((await refresh(a.body.refreshToken)).status).toBe(200);
    expect((await refresh(b.body.refreshToken)).status).toBe(401);
    expect((await refresh(c.body.refreshToken)).status).toBe(401);
  });

  it("tanpa token → 401, token ngawur → 401", async () => {
    expect(
      (
        await request(app)
          .post(`${API}/auth/refresh-token`)
          .set(MOBILE)
          .send({})
      ).status,
    ).toBe(401);
    expect((await refresh("bukan-token")).status).toBe(401);
  });
});
