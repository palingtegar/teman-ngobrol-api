import "reflect-metadata";
import { Context, createMockContext, MockContext } from "../../../test/context";
import { GeoService } from "./geo.service";

describe("GeoService", () => {
  let mockCtx: MockContext;
  let service: GeoService;

  beforeEach(() => {
    mockCtx = createMockContext();
    service = new GeoService((mockCtx as unknown as Context).prisma as any);
  });

  afterEach(() => jest.clearAllMocks());

  it("provinsi: urut nama, search tidak peka huruf besar-kecil", async () => {
    mockCtx.prisma.province.findMany.mockResolvedValueOnce([] as any);
    await service.getProvinces({ search: "jawa" });
    expect(mockCtx.prisma.province.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: { contains: "jawa", mode: "insensitive" } },
        orderBy: { name: "asc" },
      }),
    );
  });

  it("provinsi tanpa search: tanpa filter", async () => {
    mockCtx.prisma.province.findMany.mockResolvedValueOnce([] as any);
    await service.getProvinces({});
    expect(mockCtx.prisma.province.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it.each([
    ["getCities", "province", "provinceId", "geo.provinceNotFound"],
    ["getDistricts", "city", "cityId", "geo.cityNotFound"],
    ["getSubdistricts", "district", "districtId", "geo.districtNotFound"],
  ] as const)(
    "%s: 404 kalau induknya tidak ada",
    async (method, table, field, code) => {
      (mockCtx.prisma[table].findUnique as jest.Mock).mockResolvedValueOnce(
        null,
      );
      await expect(
        (service[method] as (dto: object) => Promise<unknown>)({
          [field]: 999,
        }),
      ).rejects.toMatchObject({ status: 404, code });
    },
  );

  it("kab/kota difilter per provinsi dan membawa jenisnya", async () => {
    mockCtx.prisma.province.findUnique.mockResolvedValueOnce({ id: 1 } as any);
    mockCtx.prisma.city.findMany.mockResolvedValueOnce([] as any);
    await service.getCities({ provinceId: 1 });
    expect(mockCtx.prisma.city.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { provinceId: 1 },
        select: { id: true, code: true, name: true, type: true },
      }),
    );
  });
});
