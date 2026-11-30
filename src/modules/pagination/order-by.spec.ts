import { buildOrderBy } from "./order-by";
import { SortOrder } from "./types";

const columns: Record<string, (d: "asc" | "desc") => object> = {
  createdAt: (d: "asc" | "desc") => ({ createdAt: d }),
  slug: (d: "asc" | "desc") => ({ slug: d }),
};
const tie = (d: "asc" | "desc"): object => ({ id: d });

describe("buildOrderBy", () => {
  it("kolom diminta + penentu urutan stabil (id) searah", () => {
    expect(
      buildOrderBy(columns, "slug", SortOrder.ASC, tie, "createdAt"),
    ).toEqual([{ slug: "asc" }, { id: "asc" }]);
    expect(
      buildOrderBy(columns, "slug", SortOrder.DESC, tie, "createdAt"),
    ).toEqual([{ slug: "desc" }, { id: "desc" }]);
  });

  it("kolom yang tidak ada di daftar putih jatuh ke cadangan", () => {
    expect(
      buildOrderBy(columns, "pinHash", SortOrder.DESC, tie, "createdAt"),
    ).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
  });
});
