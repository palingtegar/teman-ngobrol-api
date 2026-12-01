# Handoff — `teman-ngobrol-api`

**Terakhir diperbarui:** 29 November 2026  
**Stack:** Node.js, Express, TypeScript, Prisma ORM, PostgreSQL 18  
**Dev Server:** `http://localhost:8006` (`GET /health` → `{"status":"ok","db":"ok"}`)  
**Database:** `teman_ngobrol_dev` & `teman_ngobrol_test`  
**Miro Board (ERD & Flowchart):** `https://miro.com/app/board/uXjVEI3od9A=/`

---

## 1. Status Pekerjaan Selesai

- **Cloning & Cleanup**: Bersih total dari modul loyalty/SaaS lama (`merchant`, `customer`, `plan`, `subscription`, `claim-code`, `OutletAddress`, `Revisitly`).
- **Prisma Schema (`prisma/schema/`)**:
  - `user.prisma` — Role `USER | MENTOR | ADMIN | SUPERADMIN`, `passwordHash`, optional 2FA `pinHash`, relasi ke `Product`, `EventSpeaker`, `Entitlement`.
  - `auth.prisma` — Hybrid auth (`LOCAL | GOOGLE`, OTP-first register → password+name, password login, optional 2FA PIN, `Session`, `TrustedDevice`, `LoginAttempt`).
  - `address.prisma` — `UserAddress` user-scoped (maks 5 aktif, `AddressPurpose: DOMICILE | SHIPPING`, `isDefault` per `(userId, purpose)`).
  - `product.prisma` — Unified `Product` (`TICKET | DIGITAL_PRODUCT | MERCH`), `ProductVariant` (dengan `discountId` untuk diskon 100% event gratis), `EventDetail`, `EventSpeaker`, `ProductAsset`, `Entitlement`.
  - `promotion.prisma` — `Discount` & `Voucher` menargetkan `TICKET | DIGITAL_PRODUCT | MERCH`.
  - `billing.prisma` — `Order` (`shippingAmount`, `shippingAddressSnapshot`), `OrderItem` (`productId`, `variantId`, `entitlements`), `Payment` (termasuk `PaymentMethod.DISCOUNT_FULL`), `Invoice`.
  - `article.prisma` — Aktif: type ARTICLE (blog) & CAMPUS (isi halaman kampus via `Campus.articleId`), `ArticleCampus` untuk artikel terkait; isi = dokumen Tiptap (`bodyJson`) yang dirender API ke HTML (`src/modules/article/article-body.ts`).
- **Migrasi & Seed**:
  - Migrasi awal `20261129091109_init` terpasang (31 domain tables).
  - Wilayah Indonesia ter-seed (`npm run seed:wilayah`: 38 provinsi, 514 kota/kab, 7.285 kecamatan, 83.762 kelurahan).
  - Seed SUPERADMIN (`prisma/seed.ts`) mendukung `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, dan `SEED_ADMIN_PASSWORD` (hash `argon2`).
  - Akun dev aktif: **`iwafaraget@gmail.com`** / **`Admin123`** (`SUPERADMIN`, `id: 2`).
- **Verifikasi**:
  - `npm run test:unit`: **29/29 suites passed (239/239 tests)**.
  - `npm run build`: **0 errors**.

---

## 2. Langkah Berikutnya

1. **Modul `src/modules/product/`**:
   - CRUD `Product`, `ProductVariant`, `EventDetail`, `EventSpeaker`, `ProductAsset`, & `Entitlement` (E-Ticket QR / akses digital).
   - Sambungkan `CheckoutService` agar pembelian `TICKET` / `DIGITAL_PRODUCT` / `MERCH` membuat `Order` dan otomatis melunasi via `DISCOUNT_FULL` serta menerbitkan `Entitlement` bila total `=== 0` (diskon 100%).
2. **Perbaikan Minor OpenAPI**:
   - Quote string `description:` yang mengandung tanda titik dua (`:`) pada baris 16 & 27 di `src/modules/billing/checkout.openapi.ts` untuk menghilangkan warning non-fatal `YAMLSemanticError` saat startup.
