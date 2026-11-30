import { PaginationService } from "./pagination.service";

describe("PaginationService.paginate", () => {
  const service = new PaginationService();
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

  it("halaman 2 dari 25 baris, 10 per halaman: skip 10, take 10, meta lengkap", async () => {
    const findMany = jest.fn().mockResolvedValue(rows(10));
    const res = await service.paginate(
      { page: 2, take: 10 },
      findMany,
      async () => 25,
    );
    expect(findMany).toHaveBeenCalledWith({ skip: 10, take: 10 });
    expect(res.meta).toEqual({
      page: 2,
      perPage: 10,
      total: 25,
      totalPages: 3,
      hasNext: true,
      hasPrevious: true,
    });
  });

  it("halaman terakhir: tidak ada halaman berikutnya", async () => {
    const res = await service.paginate(
      { page: 3, take: 10 },
      async () => rows(5),
      async () => 25,
    );
    expect(res.meta).toMatchObject({
      hasNext: false,
      hasPrevious: true,
      totalPages: 3,
    });
  });

  it("daftar kosong: satu halaman, tanpa berikutnya/sebelumnya", async () => {
    const res = await service.paginate(
      { page: 1, take: 10 },
      async () => [],
      async () => 0,
    );
    expect(res).toEqual({
      data: [],
      meta: {
        page: 1,
        perPage: 10,
        total: 0,
        totalPages: 1,
        hasNext: false,
        hasPrevious: false,
      },
    });
  });

  it("all: tanpa skip/take, meta satu halaman penuh", async () => {
    const findMany = jest.fn().mockResolvedValue(rows(25));
    const res = await service.paginate(
      { page: 7, take: 10, all: true },
      findMany,
      async () => 25,
    );
    expect(findMany).toHaveBeenCalledWith({});
    expect(res.meta).toEqual({
      page: 1,
      perPage: 25,
      total: 25,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    });
  });

  it("data dan hitungan dijalankan bersamaan", async () => {
    const order: string[] = [];
    await service.paginate(
      { page: 1, take: 5 },
      async () => (order.push("data"), []),
      async () => (order.push("count"), 0),
    );
    expect(order.sort()).toEqual(["count", "data"]);
  });
});
