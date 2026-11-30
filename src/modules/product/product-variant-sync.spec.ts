import "reflect-metadata";
import { createMockContext, MockContext } from "../../../test/context";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { syncProductVariants } from "./product-variant-sync";

describe("syncProductVariants", () => {
  let mockCtx: MockContext;
  let tx: Prisma.TransactionClient;

  beforeEach(() => {
    mockCtx = createMockContext();
    tx = mockCtx.prisma as unknown as Prisma.TransactionClient;
    mockCtx.prisma.product.findUniqueOrThrow.mockResolvedValue({
      type: "TICKET",
    } as never);
    mockCtx.prisma.productVariant.findMany.mockResolvedValue([
      { id: 1, soldCount: 3 },
      { id: 2, soldCount: 0 },
    ] as never);
  });

  it("update varian lama, buat varian baru, soft delete yang dibuang", async () => {
    await syncProductVariants(
      tx,
      10,
      [
        { id: 1, name: " Reguler ", price: 50_000, stock: 10 },
        { name: "VIP", price: 150_000, stock: 5, isDefault: true },
      ],
      "event.variantNotFound",
    );

    expect(mockCtx.prisma.productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [2] } },
      data: expect.objectContaining({ isActive: false, sku: null }),
    });
    expect(mockCtx.prisma.productVariant.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: expect.objectContaining({ name: "Reguler", isDefault: false }),
    });
    expect(mockCtx.prisma.productVariant.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 10,
        name: "VIP",
        isDefault: true,
        order: 1,
      }),
    });
  });

  it("baris pertama jadi default kalau tidak ada yang ditandai", async () => {
    await syncProductVariants(
      tx,
      10,
      [
        { id: 2, name: "A", price: 0 },
        { id: 1, name: "B", price: 0 },
      ],
      "event.variantNotFound",
    );

    expect(mockCtx.prisma.productVariant.updateMany).not.toHaveBeenCalled();
    expect(mockCtx.prisma.productVariant.update).toHaveBeenNthCalledWith(1, {
      where: { id: 2 },
      data: expect.objectContaining({ isDefault: true }),
    });
    expect(mockCtx.prisma.productVariant.update).toHaveBeenNthCalledWith(2, {
      where: { id: 1 },
      data: expect.objectContaining({ isDefault: false }),
    });
  });

  it("tolak id varian milik produk lain", async () => {
    await expect(
      syncProductVariants(
        tx,
        10,
        [{ id: 99, name: "X", price: 0 }],
        "merchandise.variantNotFound",
      ),
    ).rejects.toMatchObject({ code: "merchandise.variantNotFound" });
    expect(mockCtx.prisma.productVariant.update).not.toHaveBeenCalled();
  });

  it("tolak stok di bawah jumlah terjual", async () => {
    const result = syncProductVariants(
      tx,
      10,
      [{ id: 1, name: "Reguler", price: 0, stock: 2 }],
      "event.variantNotFound",
    );
    await expect(result).rejects.toBeInstanceOf(ApiError);
    await expect(result).rejects.toMatchObject({
      code: "product.stockBelowSold",
      status: 400,
    });
  });

  it("tolak diskon dengan sasaran berbeda dari jenis produk", async () => {
    mockCtx.prisma.discount.findMany.mockResolvedValue([
      { target: "MERCH" },
    ] as never);
    await expect(
      syncProductVariants(
        tx,
        10,
        [{ id: 1, name: "Reguler", price: 0, discountId: 5 }],
        "event.variantNotFound",
      ),
    ).rejects.toMatchObject({ code: "promotion.targetMismatch" });
  });
});
