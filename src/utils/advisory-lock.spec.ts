import { withAdvisoryLock } from "./advisory-lock";

describe("withAdvisoryLock", () => {
  const mk = (locked: boolean) => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([{ locked }]) };
    const prisma = {
      $transaction: jest.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
    };
    return { tx, prisma };
  };

  it("kunci didapat: pekerjaan berjalan dan hasilnya dikembalikan", async () => {
    const { prisma } = mk(true);
    const work = jest.fn().mockResolvedValue(42);
    const res = await withAdvisoryLock(prisma as any, 1, work);
    expect(res).toEqual({ ran: true, result: 42 });
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("kunci dipegang instance lain: pekerjaan dilewati", async () => {
    const { prisma } = mk(false);
    const work = jest.fn();
    const res = await withAdvisoryLock(prisma as any, 1, work);
    expect(res).toEqual({ ran: false });
    expect(work).not.toHaveBeenCalled();
  });

  it("error pekerjaan naik ke pemanggil (kunci ikut lepas bersama transaksi)", async () => {
    const { prisma } = mk(true);
    await expect(
      withAdvisoryLock(prisma as any, 1, async () => {
        throw new Error("gagal");
      }),
    ).rejects.toThrow("gagal");
  });

  it("batas waktu transaksi diatur lebih longgar dari default 5 detik", async () => {
    const { prisma } = mk(true);
    await withAdvisoryLock(prisma as any, 1, async () => 1);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 120_000,
      maxWait: 5_000,
    });
  });
});
