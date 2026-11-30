# teman-ngobrol-api — Dokumentasi

Backend REST API untuk **Teman Ngobrol** (platform edukasi, studi lanjut, event/webinar, produk digital, dan merchandise).

Menggunakan **hybrid auth**: registrasi OTP-first lalu set password + profil, login fleksibel via **Email OTP**, **Password**, atau **Google OAuth**, dengan **PIN 6 digit** sebagai lapisan 2FA opsional (`ALWAYS` atau `NEW_DEVICE`).

## Daftar dokumen

| File | Isi |
| --- | --- |
| [HANDOFF.md](HANDOFF.md) | Status terkini backend, schema selesai, seed SUPERADMIN, & langkah berikutnya |
| [project-map.md](project-map.md) | Peta proyek Teman Ngobrol, tautan board Miro (ERD & flowchart), dan pembagian modul |
| [architecture.md](architecture.md) | Stack, struktur folder, request pipeline, DI, konvensi error/validasi/query/paginasi, schema |
| [modules/auth.md](modules/auth.md) | Identify, registrasi OTP-first + password, login OTP/Password/Google, 2FA PIN opsional, sesi, device |
| [modules/user.md](modules/user.md) | Profil sendiri, admin user management, hierarki role (`USER`, `MENTOR`, `ADMIN`, `SUPERADMIN`), soft delete |
| [modules/address.md](modules/address.md) | Buku alamat user (`DOMICILE` & `SHIPPING`, opsional di profil) dan data wilayah Indonesia |
| [modules/product.md](modules/product.md) | Katalog terpadu (`TICKET`, `DIGITAL_PRODUCT`, `MERCH`), variant, `EventDetail`, `EventSpeaker`, `ProductAsset`, `Entitlement` |
| [modules/promotion.md](modules/promotion.md) | Diskon (termasuk diskon 100% untuk event gratis) dan voucher berkode |
| [modules/billing.md](modules/billing.md) | Order, Payment (DOKU / `DISCOUNT_FULL`), Invoice & PDF, audit trail |
| [modules/upload.md](modules/upload.md) | Upload multipart, presign R2, delete, validasi file |
| [modules/mail.md](modules/mail.md) | MailService, template Handlebars per bahasa (`id`, `en`) |
| [i18n.md](i18n.md) | Pesan API dua bahasa (`Accept-Language`), format `{ code, message }` |
| [security-ci.md](security-ci.md) | CI keamanan: npm audit, gitleaks, Semgrep, Dependabot |
| [modules/health-pagination-prisma.md](modules/health-pagination-prisma.md) | Modul pendukung: health check, paginasi, Prisma |
| [middleware-and-utils.md](middleware-and-utils.md) | Middleware dan utilitas lintas modul |

> Konvensi penamaan fungsi, query daftar, dan paginasi: lihat [architecture.md](architecture.md) bagian "Konvensi penamaan, query, dan paginasi".

## Alur Auth Singkat

```
Email ──► password-option ──► login/password ───────────────────────┬─► token
      └──► identify(email) ─┬─► REGISTER ─► register/verify-otp     │
                            │             ─► register/complete ──────┼─► token
                            └─► LOGIN    ─► login/verify-otp ───────┼─► pinRequired ─► login/pin/verify ─► token
Google ──► callback ────────────────────────────────────────────────┘
```

## Ringkasan Endpoint Aktif

Semua di bawah prefix `/api/v1` (kecuali `/health`).

| Modul | Endpoint Utama | Auth |
| --- | --- | --- |
| health | `GET /health` | publik |
| auth | `POST /auth/password-option`, `/auth/identify`, `/auth/otp/resend`, `/auth/register/verify-otp`, `/auth/register/complete` | publik |
| auth | `POST /auth/login/verify-otp`, `/auth/login/password`, `/auth/login/pin/verify`, `/auth/login/pin/forgot`, `/auth/login/pin/reset/*` | publik / pinToken |
| auth | `POST /auth/refresh-token`, `/auth/logout`, `GET/DELETE /auth/sessions/*`, `GET/DELETE /auth/devices/*` | refresh / JWT |
| auth | `GET /auth/password/status`, `POST /auth/password/set`, `GET/POST/PATCH /auth/pin/*` | JWT |
| auth | `GET /auth/google`, `GET /auth/google/callback` | publik |
| user | `GET/PATCH /users/me`, `GET /users/me/login-history` | JWT |
| user | `GET /users`, `GET /users/stats`, `GET/PATCH/DELETE /users/:id` | JWT + ADMIN/SUPERADMIN |
| geo | `GET /geo/provinces`, `/geo/cities`, `/geo/districts`, `/geo/subdistricts` | publik / JWT |
| address | `GET/POST /addresses`, `GET/PATCH/DELETE /addresses/:id` (`?purpose=DOMICILE\|SHIPPING`) | JWT (milik sendiri) |
| promotion | `GET/POST/PATCH/DELETE /discounts/*`, `GET/POST/PATCH/DELETE /vouchers/*` | JWT + ADMIN/SUPERADMIN |
| billing | `GET /checkout/mine`, `/checkout/:publicId`, `PUT/DELETE /checkout/:publicId/voucher`, `POST /checkout/:publicId/pay` | JWT |
| billing | `GET /orders`, `/orders/:id`, `POST /orders/:id/cancel`, `/orders/:id/invoices`, `GET /invoices/:invoiceNo/pdf` | JWT + ADMIN/SUPERADMIN |
| upload | `POST /upload`, `POST /upload/presign`, `DELETE /upload` | JWT |

Swagger UI: `GET /api/docs`. Spec JSON: `GET /api/docs.json`.

## Menjalankan Lokal

```sh
cp .env.example .env         # isi DATABASE_URL, JWT_SECRET, MAIL_*
npm install
npx prisma migrate dev
npm run seed:wilayah         # isi 38 provinsi s.d. 83.762 kelurahan
npx prisma db seed           # buat SUPERADMIN pertama
npm run dev                  # port 8006
```

Test & Build:

```sh
npm run test:unit            # tanpa database
npm run test:integration     # butuh Postgres test kosong
npm run build                # tsc + salin template email
```
