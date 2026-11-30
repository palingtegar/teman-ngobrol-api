import "reflect-metadata";
import { createMockContext, MockContext } from "../../../test/context";
import { PaginationService } from "../pagination/pagination.service";
import { AddressService } from "./address.service";

const makeRow = (overrides: Record<string, unknown> = {}) => ({
  id: 10,
  userId: 1,
  addressId: 20,
  purpose: "DOMICILE",
  label: "Rumah",
  recipientName: null,
  recipientPhone: null,
  isDefault: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
  address: {
    id: 20,
    street: "Jl. Braga 1",
    notes: null,
    postalCode: "40111",
    subdistrictId: 100,
    latitude: null,
    longitude: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    subdistrict: {
      id: 100,
      code: "32.73.01.1001",
      name: "Braga",
      district: {
        id: 10,
        code: "32.73.01",
        name: "Sumur Bandung",
        city: {
          id: 1,
          code: "32.73",
          name: "Bandung",
          type: "KOTA",
          province: { id: 32, code: "32", name: "Jawa Barat" },
        },
      },
    },
  },
  ...overrides,
});

describe("AddressService (UserAddress)", () => {
  let mockCtx: MockContext;
  let service: AddressService;

  beforeEach(() => {
    mockCtx = createMockContext();
    service = new AddressService(
      mockCtx.prisma as any,
      new PaginationService(),
    );
    mockCtx.prisma.$transaction.mockImplementation(async (cb: any) =>
      cb(mockCtx.prisma),
    );
  });

  const baseDto = {
    label: "Rumah",
    street: "Jl. Braga 1",
    subdistrictId: 100,
  };

  it("rejects half coordinates on create and update", async () => {
    await expect(
      service.createAddress(1, { ...baseDto, latitude: -6.9 }),
    ).rejects.toMatchObject({ status: 400, code: "address.coordinatesPair" });

    await expect(
      service.updateAddress(1, 10, { longitude: 107.6 }),
    ).rejects.toMatchObject({ status: 400, code: "address.coordinatesPair" });
  });

  it("throws 404 when subdistrict is missing", async () => {
    mockCtx.prisma.subdistrict.findUnique.mockResolvedValueOnce(null);
    await expect(service.createAddress(1, baseDto)).rejects.toMatchObject({
      status: 404,
      code: "geo.subdistrictNotFound",
    });
  });

  it("throws 400 when user already has 1 active DOMICILE address", async () => {
    mockCtx.prisma.subdistrict.findUnique.mockResolvedValueOnce({ id: 100 } as any);
    mockCtx.prisma.userAddress.count.mockResolvedValueOnce(1);
    await expect(service.createAddress(1, baseDto)).rejects.toMatchObject({
      status: 400,
      code: "address.domicileLimitReached",
    });
  });

  it("throws 400 when user already has 5 active SHIPPING addresses", async () => {
    mockCtx.prisma.subdistrict.findUnique.mockResolvedValueOnce({ id: 100 } as any);
    mockCtx.prisma.userAddress.count.mockResolvedValueOnce(5);
    await expect(
      service.createAddress(1, { ...baseDto, purpose: "SHIPPING" }),
    ).rejects.toMatchObject({
      status: 400,
      code: "address.shippingLimitReached",
    });
  });

  it("creates first DOMICILE address as default and returns flat view", async () => {
    mockCtx.prisma.subdistrict.findUnique.mockResolvedValueOnce({ id: 100 } as any);
    mockCtx.prisma.userAddress.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    mockCtx.prisma.userAddress.updateMany.mockResolvedValueOnce({ count: 0 });
    mockCtx.prisma.address.create.mockResolvedValueOnce({ id: 20 } as any);
    mockCtx.prisma.userAddress.create.mockResolvedValueOnce(makeRow() as any);

    const res = await service.createAddress(1, baseDto);
    expect(res.purpose).toBe("DOMICILE");
    expect(res.isDefault).toBe(true);
    expect(res.city.name).toBe("Bandung");
    expect(res.province.name).toBe("Jawa Barat");
  });

  it("soft-deletes user address owned by user", async () => {
    mockCtx.prisma.userAddress.updateMany.mockResolvedValueOnce({ count: 1 });
    await expect(service.deleteAddress(1, 10)).resolves.toEqual({ id: 10 });
  });

  it("throws 404 when deleting address not owned or missing", async () => {
    mockCtx.prisma.userAddress.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.deleteAddress(1, 999)).rejects.toMatchObject({
      status: 404,
      code: "address.notFound",
    });
  });
});
