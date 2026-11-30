import PDFDocument from "pdfkit";

/** Bentuk data yang dibutuhkan PDF (turunan `InvoiceService.forPdf`). */
export interface InvoicePdfData {
  invoiceNo: string;
  status: "ISSUED" | "PAID" | "VOID";
  subtotal: number;
  discountAmount: number;
  voucherAmount: number;
  taxAmount: number;
  total: number;
  seller: { name: string; address: string | null; taxId: string | null };
  buyer: {
    name: string | null;
    email: string | null;
    phone: string | null;
    taxId: string | null;
  };
  issuedAt: Date;
  dueAt: Date | null;
  paidAt: Date | null;
  order: { orderNo: string };
  payments: { method: string; status: string }[];
  /** Salinan baris item pada Invoice (kolom `lines`). */
  lines: {
    name: string;
    intervalMonths: number | null;
    quantity: number;
    unitPrice: number;
    discountAmount: number;
    lineTotal: number;
    periodStart: Date | null;
    periodEnd: Date | null;
  }[];
}

type Lang = "id" | "en";

const TEXT = {
  id: {
    invoice: "INVOICE",
    billTo: "DITAGIHKAN KEPADA",
    details: "RINCIAN",
    number: "Nomor invoice",
    order: "Nomor pesanan",
    issued: "Tanggal terbit",
    due: "Jatuh tempo",
    paid: "Dibayar pada",
    method: "Metode pembayaran",
    methods: {
      GATEWAY_CHECKOUT: "QRIS, VA, atau e-wallet",
      MANUAL_TRANSFER: "Transfer manual",
      CARD_AUTO_DEBIT: "Kartu (auto debit)",
    } as Record<string, string>,
    free: "Tanpa pembayaran (Rp 0)",
    taxId: "NPWP",
    no: "No",
    desc: "Deskripsi",
    months: "bulan",
    period: "Periode",
    qty: "Jml",
    price: "Harga",
    discount: "Diskon",
    amount: "Jumlah",
    subtotal: "Subtotal",
    discountTotal: "Diskon",
    voucher: "Voucher",
    tax: "Pajak",
    total: "TOTAL",
    status: { PAID: "LUNAS", ISSUED: "BELUM LUNAS", VOID: "DIBATALKAN" },
    note: {
      PAID: "Terima kasih. Pembayaran sudah kami terima.",
      ISSUED: "Mohon selesaikan pembayaran sebelum batas jatuh tempo.",
      VOID: "Invoice ini dibatalkan.",
    },
    footer: "Dokumen ini dibuat otomatis oleh sistem Revisitly.",
    page: "Halaman",
  },
  en: {
    invoice: "INVOICE",
    billTo: "BILLED TO",
    details: "DETAILS",
    number: "Invoice number",
    order: "Order number",
    issued: "Issue date",
    due: "Due date",
    paid: "Paid on",
    method: "Payment method",
    methods: {
      GATEWAY_CHECKOUT: "QRIS, VA, or e-wallet",
      MANUAL_TRANSFER: "Manual transfer",
      CARD_AUTO_DEBIT: "Card (auto debit)",
    } as Record<string, string>,
    free: "No payment (Rp 0)",
    taxId: "Tax ID",
    no: "No",
    desc: "Description",
    months: "months",
    period: "Period",
    qty: "Qty",
    price: "Price",
    discount: "Discount",
    amount: "Amount",
    subtotal: "Subtotal",
    discountTotal: "Discount",
    voucher: "Voucher",
    tax: "Tax",
    total: "TOTAL",
    status: { PAID: "PAID", ISSUED: "UNPAID", VOID: "VOID" },
    note: {
      PAID: "Thank you. We have received your payment.",
      ISSUED: "Please complete the payment before the due date.",
      VOID: "This invoice has been voided.",
    },
    footer:
      "This document was generated automatically by the Revisitly system.",
    page: "Page",
  },
} as const;

// Warna label dan watermark per status (setara token success, brand, dan muted tema neu).
const STATUS_COLOR = {
  PAID: "#0e6e4d",
  ISSUED: "#2c99d6",
  VOID: "#6f7a90",
} as const;

const INK = "#162647";
const MUTED = "#4a5a7a";
const RULE = "#dfe4ee";
const BRAND = "#2c99d6";
const MARGIN = 48;

const money = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;

function dateTime(d: Date, lang: Lang) {
  return `${new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(d)} WIB`;
}

function day(d: Date, lang: Lang) {
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

/** Nama file aman dari nomor invoice ("INV-2026-000018" -> "Invoice-INV-2026-000018.pdf"). */
export const invoicePdfFilename = (invoiceNo: string) =>
  `Invoice-${invoiceNo.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`;

/**
 * PDF invoice A4, disalin dari PDF invoice Soone: kop (penjual dan judul), label status besar
 * bergaya cap, watermark status diagonal di setiap halaman, penagihan dan rincian, tabel baris,
 * total, dan catatan. Bahasa mengikuti `lang`. Tabel memakai salinan baris pada Invoice, jadi
 * dokumen tetap sama walau plan atau harga berubah.
 */
export function renderInvoicePdf(
  inv: InvoicePdfData,
  lang: Lang,
): Promise<Buffer> {
  const L = TEXT[lang];
  const color = STATUS_COLOR[inv.status];
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Invoice ${inv.invoiceNo}`, Author: inv.seller.name },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const W = doc.page.width;
  const H = doc.page.height;
  const right = W - MARGIN;
  const contentW = W - MARGIN * 2;

  const watermark = () => {
    doc.save();
    doc.fillColor(color).fillOpacity(0.08);
    doc.rotate(-35, { origin: [W / 2, H / 2] });
    const text = L.status[inv.status];
    // Lebar teks diratakan ke ~440pt supaya diagonalnya tidak terpotong tepi.
    doc.font("Helvetica-Bold").fontSize(100);
    const size = Math.min(130, (440 / doc.widthOfString(text)) * 100);
    doc.fontSize(size);
    const w = doc.widthOfString(text);
    doc.text(text, (W - w) / 2, H / 2 - size / 2, { lineBreak: false });
    doc.restore();
    doc.fillOpacity(1);
  };

  // Watermark dipasang di halaman pertama dan tiap halaman tambahan.
  watermark();
  doc.on("pageAdded", watermark);

  // --- Kop: nama penjual (merek) dan judul ---
  doc
    .fillColor(INK)
    .font("Helvetica-Bold")
    .fontSize(26)
    .text(inv.seller.name.toLowerCase(), MARGIN, MARGIN, {
      width: contentW / 2,
    });
  doc.rect(MARGIN, MARGIN + 34, 34, 3).fill(BRAND);
  let sellerY = MARGIN + 46;
  doc.font("Helvetica").fontSize(8.5).fillColor(MUTED);
  for (const l of [
    inv.seller.address,
    inv.seller.taxId ? `${L.taxId}: ${inv.seller.taxId}` : null,
  ]) {
    if (!l) continue;
    doc.text(l, MARGIN, sellerY, { width: contentW / 2 - 20 });
    sellerY = doc.y + 1;
  }
  doc
    .fillColor(INK)
    .font("Helvetica-Bold")
    .fontSize(22)
    .text(L.invoice, MARGIN, MARGIN, { width: contentW, align: "right" });
  doc
    .fillColor(MUTED)
    .font("Helvetica")
    .fontSize(10)
    .text(inv.invoiceNo, MARGIN, MARGIN + 28, {
      width: contentW,
      align: "right",
    });

  // --- Label status besar (cap) ---
  const stamp = L.status[inv.status];
  doc.save();
  doc.rotate(-4, { origin: [right - 80, MARGIN + 78] });
  doc.font("Helvetica-Bold").fontSize(20);
  const sw = doc.widthOfString(stamp) + 36;
  const sx = right - sw;
  const sy = MARGIN + 56;
  doc.lineWidth(2.5).roundedRect(sx, sy, sw, 38, 6).stroke(color);
  doc.fillColor(color).text(stamp, sx, sy + 9, { width: sw, align: "center" });
  doc.restore();

  // --- Penagihan dan rincian ---
  let y = Math.max(MARGIN + 118, sellerY + 14);
  doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8.5);
  doc.text(L.billTo, MARGIN, y, { characterSpacing: 1.2 });
  doc.text(L.details, MARGIN + contentW / 2 + 20, y, { characterSpacing: 1.2 });
  y += 16;
  const buyerLines = [
    inv.buyer.email,
    inv.buyer.phone,
    inv.buyer.taxId ? `${L.taxId}: ${inv.buyer.taxId}` : null,
  ].filter(Boolean) as string[];
  doc
    .fillColor(INK)
    .font("Helvetica-Bold")
    .fontSize(11)
    .text(inv.buyer.name ?? "-", MARGIN, y, { width: contentW / 2 - 20 });
  doc.font("Helvetica").fontSize(10).fillColor(MUTED);
  let ly = doc.y + 2;
  for (const l of buyerLines) {
    doc.text(l, MARGIN, ly, { width: contentW / 2 - 20 });
    ly = doc.y + 1;
  }

  const paid = inv.payments.find((p) => p.status === "CONFIRMED");
  const methodRaw = (paid ?? inv.payments[0])?.method;
  const method = methodRaw
    ? (L.methods[methodRaw] ?? methodRaw)
    : inv.total === 0
      ? L.free
      : "-";
  const rows: [string, string][] = [
    [L.number, inv.invoiceNo],
    [L.order, inv.order.orderNo],
    [L.issued, dateTime(inv.issuedAt, lang)],
    inv.paidAt && inv.status === "PAID"
      ? [L.paid, dateTime(inv.paidAt, lang)]
      : inv.dueAt
        ? [L.due, dateTime(inv.dueAt, lang)]
        : [L.due, "-"],
    [L.method, method],
  ];
  const lx = MARGIN + contentW / 2 + 20;
  const lw = contentW / 2 - 20;
  let ry = y;
  for (const [k, v] of rows) {
    doc
      .fillColor(MUTED)
      .font("Helvetica")
      .fontSize(9)
      .text(k, lx, ry, { width: 92 });
    doc
      .fillColor(INK)
      .fontSize(9.5)
      .text(v, lx + 96, ry, { width: lw - 96 });
    ry = Math.max(doc.y, ry + 14) + 2;
  }
  y = Math.max(ly, ry) + 22;

  // --- Tabel baris ---
  const col = {
    no: MARGIN,
    desc: MARGIN + 28,
    qty: MARGIN + contentW - 235,
    price: MARGIN + contentW - 190,
    disc: MARGIN + contentW - 120,
    amt: MARGIN + contentW - 62,
  };
  const head = () => {
    doc.rect(MARGIN, y, contentW, 22).fill("#eef2f8");
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8.5);
    doc.text(L.no, col.no + 6, y + 7, { width: 22 });
    doc.text(L.desc, col.desc, y + 7, { width: col.qty - col.desc - 8 });
    doc.text(L.qty, col.qty, y + 7, { width: 38, align: "right" });
    doc.text(L.price, col.price, y + 7, { width: 66, align: "right" });
    doc.text(L.discount, col.disc, y + 7, { width: 54, align: "right" });
    doc.text(L.amount, col.amt, y + 7, { width: 62, align: "right" });
    y += 22;
  };
  head();
  inv.lines.forEach((l, i) => {
    const sub = [
      l.intervalMonths ? `${l.intervalMonths} ${L.months}` : null,
      l.periodStart && l.periodEnd
        ? `${L.period} ${day(l.periodStart, lang)} - ${day(l.periodEnd, lang)}`
        : null,
    ]
      .filter(Boolean)
      .join(" | ");
    const descW = col.qty - col.desc - 8;
    doc.font("Helvetica").fontSize(10);
    const nameH = doc.heightOfString(l.name, { width: descW });
    doc.fontSize(8.5);
    const subH = sub ? doc.heightOfString(sub, { width: descW }) + 2 : 0;
    const h = Math.max(nameH + subH, 14);
    if (y + h + 16 > H - 190) {
      doc.addPage();
      y = MARGIN;
      head();
    }
    const ty = y + 8;
    doc
      .fillColor(MUTED)
      .font("Helvetica")
      .fontSize(10)
      .text(String(i + 1), col.no + 6, ty, { width: 22 });
    doc.fillColor(INK).text(l.name, col.desc, ty, { width: descW });
    if (sub) {
      doc
        .fillColor(MUTED)
        .fontSize(8.5)
        .text(sub, col.desc, ty + nameH + 2, { width: descW });
    }
    doc.fontSize(10);
    doc
      .fillColor(INK)
      .text(String(l.quantity), col.qty, ty, { width: 38, align: "right" });
    doc.text(money(l.unitPrice), col.price - 10, ty, {
      width: 76,
      align: "right",
    });
    doc.text(
      l.discountAmount ? `-${money(l.discountAmount)}` : "-",
      col.disc - 14,
      ty,
      { width: 68, align: "right" },
    );
    doc.font("Helvetica-Bold").text(money(l.lineTotal), col.amt - 20, ty, {
      width: 82,
      align: "right",
    });
    y += h + 16;
    doc.moveTo(MARGIN, y).lineTo(right, y).lineWidth(0.5).stroke(RULE);
  });

  // --- Total ---
  y += 16;
  if (y > H - 170) {
    doc.addPage();
    y = MARGIN;
  }
  const tx = right - 230;
  const total = (label: string, value: string, bold = false, big = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(big ? 13 : 10);
    doc.fillColor(bold ? INK : MUTED).text(label, tx, y, { width: 120 });
    doc.fillColor(INK).text(value, tx + 100, y, { width: 130, align: "right" });
    y += big ? 22 : 17;
  };
  total(L.subtotal, money(inv.subtotal));
  if (inv.discountAmount > 0)
    total(L.discountTotal, `-${money(inv.discountAmount)}`);
  if (inv.voucherAmount > 0) total(L.voucher, `-${money(inv.voucherAmount)}`);
  if (inv.taxAmount > 0) total(L.tax, money(inv.taxAmount));
  doc.moveTo(tx, y).lineTo(right, y).lineWidth(1).stroke(INK);
  y += 8;
  total(L.total, money(inv.total), true, true);

  // --- Catatan ---
  y += 18;
  doc
    .fillColor(color)
    .font("Helvetica-Bold")
    .fontSize(10.5)
    .text(L.note[inv.status], MARGIN, y, { width: contentW });

  // --- Kaki halaman ---
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Kaki halaman berada di dalam margin bawah: nolkan agar tidak membuat halaman baru.
    doc.page.margins.bottom = 0;
    doc
      .moveTo(MARGIN, H - 56)
      .lineTo(right, H - 56)
      .lineWidth(0.5)
      .stroke(RULE);
    doc.fillColor(MUTED).font("Helvetica").fontSize(8);
    doc.text(L.footer, MARGIN, H - 46, {
      width: contentW - 80,
      lineBreak: false,
    });
    doc.text(`${L.page} ${i + 1}/${range.count}`, MARGIN, H - 46, {
      width: contentW,
      align: "right",
      lineBreak: false,
    });
  }

  doc.end();
  return done;
}
