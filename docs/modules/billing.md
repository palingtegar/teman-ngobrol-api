# Modul Billing (Order, Payment & Invoice)

Lokasi: `src/modules/billing/`. Schema: `prisma/schema/billing.prisma`.

## Prinsip Desain

- **Satu jalur transaksi** untuk semua `OrderType` / `ItemType`: `TICKET`, `DIGITAL_PRODUCT`, dan `MERCH`.
- **`Order`** adalah sumber kebenaran transaksi; **`OrderItem`** menyalin nama, harga, dan diskon saat checkout (`productId`, `variantId`, `discountId` bersifat `SET NULL` untuk audit).
- **`Payment`** mencatat tiap percobaan bayar (`GATEWAY_CHECKOUT` via DOKU, `MANUAL_TRANSFER`, atau `DISCOUNT_FULL` untuk Order Rp 0 hasil diskon 100%).
- **`Invoice`** adalah snapshot final bernomor (`INV-TAHUN-000001`), dilengkapi generator PDF (`invoice-pdf.ts`).
- **`OrderEvent`** mencatat audit trail status Order (append-only).
- **`NumberSequence`** menyediakan penomoran atomik (`ORD`, `INV`, `PAY`) per tahun.
- Khusus **`MERCH`**: `Order` menyimpan `shippingAmount` dan `shippingAddressSnapshot` (dari `UserAddress` berjenis `SHIPPING`).

## Siklus Status Order

- `PENDING` → `PAID` (saat webhook payment terkonfirmasi, atau otomatis saat `total === 0` karena diskon 100% / voucher)
- `PENDING` → `EXPIRED` (ditutup otomatis oleh penyapu 60 detik di `src/index.ts` lewat `CheckoutService.expireDue`, kuota voucher dilepas)
- `PENDING` → `CANCELED` (dibatalkan admin lewat `POST /api/v1/orders/:id/cancel`)

## Endpoint Aktif

- **Pembeli (JWT)**:
  - `GET /api/v1/checkout/mine` & `GET /api/v1/checkout/mine/:publicId`
  - `GET /api/v1/checkout/:publicId`
  - `PUT /api/v1/checkout/:publicId/voucher` & `DELETE /api/v1/checkout/:publicId/voucher`
  - `POST /api/v1/checkout/:publicId/pay` (+ `/mock-pay` di non-production)
- **Admin (`ADMIN` / `SUPERADMIN`)**:
  - `GET /api/v1/orders`, `GET /api/v1/orders/:id`, `GET /api/v1/orders/by-public/:publicId`
  - `POST /api/v1/orders/:id/cancel`, `POST /api/v1/orders/:id/invoices`
- **Invoice PDF (Pembeli pemilik Order / Admin)**:
  - `GET /api/v1/invoices/:invoiceNo/pdf`
- **Tautan Bayar Publik (`/pay/:publicId`)**:
  - `GET /api/v1/pay/:publicId`, `POST /api/v1/pay/:publicId/start`
