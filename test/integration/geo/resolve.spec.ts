import request from "supertest";
import App from "../../../src/app";
import prisma from "../../../src/prisma";
import { normalizeRegion } from "../../../src/modules/geo/geo.service";
import { API, bearer, installMailSpy, loginFull, seedUser } from "../helpers";

// Nama wilayah dari Google Maps dicocokkan ke rantai wilayah kita.
describe("Geo resolve", () => {
  const { app } = new App();
  installMailSpy();
  let token: string;
  const ids = { province: 0, kota: 0, kab: 0, district: 0, sub: 0 };

  beforeEach(async () => {
    const p = await prisma.province.create({
      data: { code: "97", name: "Jawa Uji" },
    });
    const kota = await prisma.city.create({
      data: {
        code: "97001",
        name: "Bandunguji",
        type: "KOTA",
        provinceId: p.id,
      },
    });
    const kab = await prisma.city.create({
      data: {
        code: "97002",
        name: "Bandunguji",
        type: "KABUPATEN",
        provinceId: p.id,
      },
    });
    const d = await prisma.district.create({
      data: { code: "97001001", name: "Coblong Uji", cityId: kota.id },
    });
    const s = await prisma.subdistrict.create({
      data: { code: "9700100100001", name: "Dago Uji", districtId: d.id },
    });
    Object.assign(ids, {
      province: p.id,
      kota: kota.id,
      kab: kab.id,
      district: d.id,
      sub: s.id,
    });
    await seedUser({ email: "geo@example.com" });
    token = (await loginFull(app, "geo@example.com")).body.accessToken;
  });

  afterEach(async () => {
    await prisma.subdistrict.deleteMany({
      where: { code: { startsWith: "97001" } },
    });
    await prisma.district.deleteMany({
      where: { code: { startsWith: "97001" } },
    });
    await prisma.city.deleteMany({ where: { code: { startsWith: "970" } } });
    await prisma.province.deleteMany({ where: { code: "97" } });
  });

  const resolve = (q: Record<string, string>) =>
    request(app).get(`${API}/geo/resolve`).query(q).set(bearer(token));

  it("normalisasi membuang awalan jenis wilayah dan alias provinsi", () => {
    expect(normalizeRegion("Kota Bandung")).toBe("bandung");
    expect(normalizeRegion("Kabupaten Bogor")).toBe("bogor");
    expect(normalizeRegion("Kecamatan Coblong")).toBe("coblong");
    expect(normalizeRegion("DKI Jakarta")).toBe(
      "daerah khusus ibukota jakarta",
    );
  });

  it("rantai lengkap dari nama Google, jenis kota membedakan Kota dan Kabupaten", async () => {
    const res = await resolve({
      province: "Jawa Uji",
      city: "Kota Bandunguji",
      district: "Kecamatan Coblong Uji",
      subdistrict: "Bukan Ini|Dago Uji",
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      provinceId: ids.province,
      cityId: ids.kota,
      districtId: ids.district,
      subdistrictId: ids.sub,
    });
    const kab = await resolve({
      province: "Jawa Uji",
      city: "Kabupaten Bandunguji",
    });
    expect(kab.body.cityId).toBe(ids.kab);
  });

  it("nama berbeda spasi tetap cocok (Lebak Gede = Lebakgede)", async () => {
    const res = await resolve({
      province: "Jawa Uji",
      city: "Kota Bandunguji",
      district: "Coblong Uji",
      subdistrict: "Jl. Dago No.70|Dagouji",
    });
    expect(res.body.subdistrictId).toBe(ids.sub);
  });

  it("berhenti di tingkat yang tidak pasti", async () => {
    // Tanpa awalan, Bandunguji ada dua (Kota dan Kabupaten): tidak dipilih.
    const res = await resolve({ province: "Jawa Uji", city: "Bandunguji" });
    expect(res.body).toEqual({
      provinceId: ids.province,
      cityId: null,
      districtId: null,
      subdistrictId: null,
    });
  });

  it("tanpa token -> 401", async () => {
    expect((await request(app).get(`${API}/geo/resolve`)).status).toBe(401);
  });
});
