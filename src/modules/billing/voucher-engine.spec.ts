import "reflect-metadata";
import { createMockContext, MockContext } from "../../../test/context";
import { Prisma } from "../../generated/prisma/client";
import { evaluateVoucher, orderTotal, VoucherDraft } from "./voucher-engine";

const voucher = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  code: "HEMAT10",
  target: "TICKET",
  type: "PERCENT",
  value: 10,
  maxAmount: null,
  minSubtotal: null,
  usageLimit: null,
  usedCount: 0,
  perUserLimit: 1,
  stackWithDiscount: true,
  isActive: true,
  startsAt: null,
  endsAt: null,
  translations: [{ locale: "id", name: "Hemat 10%" }],
  products: [],
  ...overrides,
});

const draft = (overrides: Partial<VoucherDraft> = {}): VoucherDraft => ({
  orderType: "TICKET",
  subtotal: 100_000,
  discountAmount: 0,
  items: [{ productId: 5, discountId: null }],
  ...overrides,
});

describe("evaluateVoucher", () => {
  let mockCtx: MockContext;
  let db: Prisma.TransactionClient;
  const now = new Date("2026-12-01T00:00:00Z");

  beforeEach(() => {
    mockCtx = createMockContext();
    db = mockCtx.prisma as unknown as Prisma.TransactionClient;
    mockCtx.prisma.voucherRedemption.count.mockResolvedValue(0);
  });

  const run = (d: VoucherDraft = draft()) =>
    evaluateVoucher(db, { userId: 1, code: "hemat10", draft: d, now });

  it("hitung potongan dari subtotal setelah diskon", async () => {
    mockCtx.prisma.voucher.findFirst.mockResolvedValue(voucher() as never);
    await expect(run(draft({ discountAmount: 20_000 }))).resolves.toMatchObject(
      { id: 7, code: "HEMAT10", name: "Hemat 10%", amount: 8_000 },
    );
  });

  it("tolak jenis produk yang berbeda", async () => {
    mockCtx.prisma.voucher.findFirst.mockResolvedValue(
      voucher({ target: "MERCH" }) as never,
    );
    await expect(run()).rejects.toMatchObject({
      code: "checkout.voucherWrongType",
    });
  });

  it("tolak produk di luar batasan voucher", async () => {
    mockCtx.prisma.voucher.findFirst.mockResolvedValue(
      voucher({ products: [{ productId: 9 }] }) as never,
    );
    await expect(run()).rejects.toMatchObject({
      code: "checkout.voucherNotForProduct",
    });
  });

  it("tolak gabung diskon bila voucher tidak boleh digabung", async () => {
    mockCtx.prisma.voucher.findFirst.mockResolvedValue(
      voucher({ stackWithDiscount: false }) as never,
    );
    await expect(
      run(
        draft({
          discountAmount: 5_000,
          items: [
            { productId: 5, discountId: null },
            { productId: 5, discountId: 3 },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "checkout.voucherNoStack" });
  });

  it("tolak bila batas per akun sudah tercapai", async () => {
    mockCtx.prisma.voucher.findFirst.mockResolvedValue(voucher() as never);
    mockCtx.prisma.voucherRedemption.count.mockResolvedValue(1);
    await expect(run()).rejects.toMatchObject({
      code: "checkout.voucherUserLimit",
    });
  });
});

describe("orderTotal", () => {
  it("ongkir dan pajak ikut dijumlah setelah potongan", () => {
    expect(
      orderTotal(
        {
          subtotal: 100_000,
          discountAmount: 10_000,
          shippingAmount: 15_000,
          taxAmount: 0,
        },
        5_000,
      ),
    ).toBe(100_000);
  });
});
