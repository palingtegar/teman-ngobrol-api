import {
  invoicePdfFilename,
  renderInvoicePdf,
  type InvoicePdfData,
} from "./invoice-pdf";

const base: Omit<InvoicePdfData, "status" | "paidAt"> = {
  invoiceNo: "INV-2026-000018",
  subtotal: 129000,
  discountAmount: 0,
  voucherAmount: 25800,
  taxAmount: 0,
  total: 103200,
  seller: {
    name: "Revisitly",
    address: "Jl. Contoh No. 1, Bandung",
    taxId: null,
  },
  buyer: {
    name: "Budi Santoso",
    email: "budi@example.com",
    phone: "081234567890",
    taxId: null,
  },
  issuedAt: new Date("2026-11-16T00:00:00Z"),
  dueAt: new Date("2026-11-17T00:00:00Z"),
  order: { orderNo: "ORD-2026-000009" },
  payments: [{ method: "GATEWAY_CHECKOUT", status: "CONFIRMED" }],
  lines: [
    {
      name: "Pro",
      intervalMonths: 1,
      quantity: 1,
      unitPrice: 129000,
      discountAmount: 0,
      lineTotal: 129000,
      periodStart: new Date("2026-11-16T00:00:00Z"),
      periodEnd: new Date("2026-12-16T00:00:00Z"),
    },
  ],
};

describe("renderInvoicePdf", () => {
  it.each(["PAID", "ISSUED", "VOID"] as const)(
    "menghasilkan PDF satu halaman untuk status %s (id dan en)",
    async (status) => {
      for (const lang of ["id", "en"] as const) {
        const pdf = await renderInvoicePdf(
          {
            ...base,
            status,
            paidAt: status === "PAID" ? new Date("2026-11-16T01:00:00Z") : null,
          },
          lang,
        );
        expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
        expect(pdf.length).toBeGreaterThan(1500);
        // satu halaman: daftar baris pendek tidak membuat halaman tambahan
        expect(pdf.toString("latin1").match(/\/Type \/Page\n/g)?.length).toBe(
          1,
        );
      }
    },
  );

  it("Invoice Rp 0 tanpa Payment, tanpa alamat penjual dan tanpa periode tetap valid", async () => {
    const pdf = await renderInvoicePdf(
      {
        ...base,
        status: "PAID",
        paidAt: new Date("2026-11-16T01:00:00Z"),
        seller: { name: "Revisitly", address: null, taxId: null },
        subtotal: 49000,
        voucherAmount: 0,
        discountAmount: 49000,
        total: 0,
        payments: [],
        lines: [
          {
            name: "Starter",
            intervalMonths: 1,
            quantity: 1,
            unitPrice: 49000,
            discountAmount: 49000,
            lineTotal: 0,
            periodStart: null,
            periodEnd: null,
          },
        ],
      },
      "id",
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("baris sangat banyak berlanjut ke halaman berikutnya", async () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({
      name: `Barang ${i}`,
      intervalMonths: null,
      quantity: 1,
      unitPrice: 1000,
      discountAmount: 0,
      lineTotal: 1000,
      periodStart: null,
      periodEnd: null,
    }));
    const pdf = await renderInvoicePdf(
      { ...base, lines, status: "ISSUED", paidAt: null },
      "id",
    );
    expect(
      pdf.toString("latin1").match(/\/Type \/Page\n/g)?.length,
    ).toBeGreaterThan(1);
  });
});

describe("invoicePdfFilename", () => {
  it("nomor Invoice dijadikan nama berkas aman", () => {
    expect(invoicePdfFilename("INV-2026-000018")).toBe(
      "Invoice-INV-2026-000018.pdf",
    );
  });
});
