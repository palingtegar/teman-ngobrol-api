# Arsitektur — Teman Ngobrol API

Dokumen ini menjelaskan stack, struktur folder, request pipeline, dan konvensi kode yang berlaku di `teman-ngobrol-api`. Peta modul dan diagram relasi ada di [project-map.md](project-map.md).

## Stack

| Lapisan         | Pilihan                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Runtime         | Node.js 22.23.4+ (`.nvmrc`; `engines` `^22.23.4 \|\| >=24.22.1`, ditegakkan `engine-strict` di `.npmrc`), TypeScript 5     |
| HTTP            | Express 5                                                                                                                  |
| ORM             | Prisma 7 (`prisma-client` generator, output ke `src/generated/prisma`), adapter `@prisma/adapter-pg`                       |
| Database        | PostgreSQL                                                                                                                 |
| DI              | tsyringe (`@injectable`, `@autoInjectable`, `container.resolve`)                                                           |
| Validasi        | class-validator + class-transformer                                                                                        |
| Auth            | Hybrid: OTP email (SHA-256) + Password (argon2) + optional 2FA PIN (argon2), JWT HS256, refresh token acak 40 byte SHA-256 |
| Email           | nodemailer + Handlebars                                                                                                    |
| Upload          | multer, file-type (magic bytes), Cloudinary atau Cloudflare R2 (AWS SDK v3)                                                |
| Keamanan HTTP   | helmet, cors, express-rate-limit, cookie-parser                                                                            |
| Log             | pino + pino-http (pino-pretty di dev)                                                                                      |
| Dokumentasi API | swagger-jsdoc + swagger-ui-express                                                                                         |
| Test            | jest + ts-jest, supertest, jest-mock-extended                                                                              |
| Tooling         | husky + commitlint (conventional commits), prettier via lint-staged                                                        |

## Struktur folder

```
src/
  index.ts              entry: start cleanup job, start App, graceful shutdown
  app.ts                Express app: middleware global, mount router, error handler
  config.ts             validasi env (class-validator) → env()
  prisma.ts             PrismaClient singleton untuk index.ts & test
  swagger.ts            OpenAPI spec dari JSDoc di router
  routes/v1/index.ts    mount /auth, /users, /upload, /geo, /addresses, /discounts, /vouchers, /checkout, /pay, /orders, /invoices
  routes/v2/index.ts    fallback ke v1 (tempat override saat ada breaking change)
  middleware/           jwt, role, validation (body), validate-query, validate-id-param, upload, error
  utils/                api-error, logger, async-handler, auth-request, auth-response,
                        client-platform, optional-field, display-name, parse-user-agent, session-cleanup, query-fields, translations
  types/express.d.ts    augment Request: user (JwtPayload), locale, validatedQuery
  modules/
    auth/               auth/password/session/pin/device service, controller, router, dto/, otp/token/google-auth service
    user/               profil sendiri + admin user management (role hierarchy: USER < MENTOR < ADMIN < SUPERADMIN)
    geo/                referensi wilayah Indonesia (provinces, cities, districts, subdistricts)
    address/            buku alamat user (DOMICILE & SHIPPING, opsional di profil)
    promotion/          discounts & vouchers (target: TICKET, DIGITAL_PRODUCT, MERCH)
    billing/            orders, payments, invoices (+ PDF), checkout, order lifecycle
    upload/             service, controller, router, providers/ (cloudinary, r2), interfaces/, factory
    mail/               mail.service + templates/<locale>/*.hbs
    health/
    pagination/
    prisma/             PrismaService (DI) + utils (prismaExclude)
prisma/
  schema/               folder schema (Prisma 7): schema.prisma, user.prisma, auth.prisma, upload.prisma,
                        address.prisma, product.prisma, promotion.prisma, billing.prisma, article.prisma, campus.prisma
  migrations/           migrasi tambahan berurutan (awal: 20261129091109_init)
  seed.ts               SUPERADMIN pertama: SEED_ADMIN_EMAIL=... npx prisma db seed
  seed.wilayah.ts       seed data wilayah Kemendagri (npm run seed:wilayah)
test/
  setup.ts              integration: prisma db push + truncate semua tabel tiap test
  context.ts            mockDeep<PrismaClient> untuk unit test
  dto-null.ts           helper test OptionalNotNull/OptionalNullable
  fixtures/             mockUser
  integration/          helpers.ts + spec per modul
docs/
```

Pola per modul: `x.router.ts` (route + swagger JSDoc + middleware) → `x.controller.ts` (ambil input, panggil service, kirim response) → `x.service.ts` (logika + Prisma). DTO di `dto/`. Spec unit di sebelah file yang diuji.

## Request pipeline

Urutan di `app.ts`:

1. `helmet` (CSP default, HSTS, dsb).
2. `cors` dengan origin dari `FRONTEND_URL` (bisa lebih dari satu, dipisah koma), `credentials: true`.
3. `globalLimiter` 200 request / 15 menit per IP. Dilewati untuk `/health` dan saat `NODE_ENV=test`.
4. `cookieParser`, `express.json`.
5. `pinoHttp` request logger (skip `/health`).
6. Router: `/health`, `/api/docs`, `/api/v1`, `/api/v2`.
7. `errorMiddleware`.

Di level route, urutan middleware yang lazim: `auth` (JWT) → `requireRole` → `validateIdParam` → `validateQuery` / `validateBody` → controller.

Controller dibungkus `asyncHandler`, jadi rejection otomatis masuk `next(err)`. Tidak ada try/catch di controller kecuali Google callback yang sengaja redirect saat gagal.

## Dependency injection

- Service diberi `@injectable()`, router `@autoInjectable()`. Router di-resolve di `routes/v1/index.ts` lewat `container.resolve(XRouter)`.
- `PrismaService` extends `PrismaClient`, dipakai lewat constructor injection di semua service.
- Unit test membuat service secara manual dengan mock (`new AuthService(mockPrisma, ...)`), jadi tidak bergantung pada container.

## Konvensi error

- Lempar `new ApiError("<namespace>.<key>", status, params?)` untuk error yang memang untuk dibaca client. Kuncinya dari katalog `src/i18n/locales/*.json`; respons `{ code, message }` (lihat [i18n.md](i18n.md)).
- `errorMiddleware` hanya meneruskan pesan `ApiError`. Error lain (bug, infra) dibalas pesan generik 500, dan selalu di-log.
- Prisma: P2002 → 409, P2003 → 400, P2025 → 404, P2024 dan init/panic error → 503.

## Konvensi validasi

- Body: `validateBody(DTO)` dengan `whitelist: true` dan `forbidNonWhitelisted: true`. Field yang tidak ada di DTO membuat request ditolak 400. Ini pertahanan utama terhadap mass assignment.
- Query: `validateQuery(DTO)`, hasil di `req.validatedQuery` (karena `req.query` getter-only di Express 5).
- Param numerik: `validateIdParam("id")` menolak non-integer dengan 400.
- Field opsional di body pakai `@OptionalNotNull()` (tolak `null`) atau `@OptionalNullable()` (terima `null`), bukan `@IsOptional()` yang meloloskan `null` ke kolom NOT NULL.

## Response auth: web vs mobile

Satu endpoint melayani dua jenis client lewat `utils/auth-response.ts`:

- **Web** (default): access token dan refresh token dikirim sebagai cookie `httpOnly`. Refresh cookie dan `pinToken` (tantangan PIN, 5 menit) di-scope ke path `/api/v1/auth`. `secure` dan `sameSite=strict` hanya di production.
- **Mobile**: client mengirim header `x-client-platform: mobile`, token dan `pinToken` dikembalikan di body JSON. Cookie tidak di-set dan tidak di-clear.

JWT middleware menerima token dari `Authorization: Bearer` atau cookie `accessToken`.

## Schema database

| Model            | Tabel               | Peran                                                                                                                                                                                                                                       |
| ---------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User             | users               | akun tanpa password. `pinHash` (argon2, null = PIN nonaktif), `pinPolicy` ALWAYS/NEW_DEVICE, `pinFailedAttempts`, `pinLockedUntil`. `publicId` uuid untuk identitas publik. `locale` bahasa akun (bawaan `id`). Soft delete via `deletedAt` |
| UserAuthProvider | user_auth_providers | LOCAL atau GOOGLE per user, unik per (provider, providerUid)                                                                                                                                                                                |
| Otp              | otps                | kode di-hash SHA-256, `purpose`, `attempts`/`maxAttempts` 5, `expiresAt` 5 menit, `verifiedAt`, `invalidatedAt`. `userId` nullable untuk OTP pra-registrasi (pakai `email`)                                                                 |
| Session          | sessions            | satu baris per refresh token. `familyId` mengelompokkan rantai rotasi, `familyCreatedAt` untuk hard cap 90 hari, `refreshTokenHash` unik, `isRevoked` + `revokedReason`                                                                     |
| TrustedDevice    | trusted_devices     | device yang sudah lolos login penuh: `deviceId` buatan client (unik per user), label, user agent, IP, `lastUsedAt`, `revokedAt`                                                                                                             |
| LoginAttempt     | login_attempts      | audit login SUCCESS/FAILED dengan alasan (USER_NOT_FOUND, ACCOUNT_INACTIVE, OTP_INVALID, PIN_INVALID, PIN_LOCKED), IP, user agent                                                                                                           |
| UserFile         | user_files          | file yang diupload user: `key` unik, `url`, `provider`                                                                                                                                                                                      |

Enum inti: `Role` USER/MENTOR/ADMIN/SUPERADMIN, `UserStatus` ACTIVE/SUSPENDED/INACTIVE, `AuthProvider` LOCAL/GOOGLE, `OtpPurpose` REGISTER/LOGIN/SET_PIN/REMOVE_PIN/RESET_PIN, `PinPolicy` ALWAYS/NEW_DEVICE, `AddressPurpose` DOMICILE/SHIPPING, `ProductType` / `OrderType` / `ItemType` TICKET/DIGITAL_PRODUCT/MERCH.

Nilai `revokedReason` yang dipakai: ROTATED, REUSE_DETECTED, LOGOUT, USER_REVOKED, PIN_RESET, SESSION_LIMIT_EXCEEDED, MAX_AGE_EXCEEDED, ROLE_CHANGED, STATUS_CHANGED, ACCOUNT_DELETED.

## Job latar belakang

`utils/session-cleanup.ts` dijalankan dari `index.ts`: setiap 24 jam menghapus sesi yang sudah expired atau yang direvoke lebih dari 30 hari lalu. Berjalan sekali saat start.

## Environment

Wajib: `PORT`, `DATABASE_URL`, `JWT_SECRET`. Opsional: `MAIL_USER`/`MAIL_PASSWORD` (Gmail SMTP), `FRONTEND_URL`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_CALLBACK_URL`, `STORAGE_PROVIDER` (`cloudinary` default atau `r2`), `UPLOAD_MAX_MB`, kredensial Cloudinary atau R2, `LOG_LEVEL`. Validasi ada di `src/config.ts`, app gagal start kalau yang wajib kosong. Khusus seed: `SEED_ADMIN_EMAIL` (wajib saat `npx prisma db seed`), `SEED_ADMIN_NAME` (opsional).

## Build

`tsconfig.json` membatasi kompilasi ke `src/` (`"include": ["src"]`), jadi `npm run build` menghasilkan `dist/index.js` dan template mail di `dist/modules/mail/templates`. Tanpa batas itu `prisma.config.ts` di root ikut dikompilasi dan seluruh output bergeser ke `dist/src/`, sehingga `npm start` gagal. `prisma/seed.ts` dijalankan lewat `ts-node`, tidak ikut build.

## Graceful shutdown

SIGTERM/SIGINT: server berhenti menerima koneksi, Prisma disconnect, exit 0. Paksa exit 1 setelah 10 detik.


## Konvensi penamaan, query, dan paginasi

**Nama fungsi** (service dan controller, semua modul):

| Pola | Arti |
|---|---|
| `getXs(query)` | daftar berhalaman |
| `getX(id)` | satu baris menurut id |
| `getXBy<Kunci>(kunci)` | satu baris menurut kunci lain: `getProductBySlug`, `getOrderByNumber`, `getInvoiceByPublicId` |
| `createX`, `updateX`, `deleteX` | tulis; perubahan status khusus: `updateXStatus` |
| `getMyXs`, `getMyXBy<Kunci>`, `cancelMyX` | milik pembeli yang login (data orang lain = 404) |
| kata kerja domain | tetap: `checkout`, `markInvoicePaid`, `reserve`/`commit`/`release`, `handleWebhook`, `expire*` |

Bukan `list`, `getOne`, `getMine`, `getManage`, `cancelByAdmin`, dsb.

**Query daftar**
- DTO bernama `GetXsDTO` (publik/pembeli) dan `GetXsAdminDTO` (superset admin). Basis: `PageQueryParams` (`page`, `take` bawaan 10 maks 100, `sortOrder`), `PageQueryRangeParams` (+`createdFrom`/`createdTo`), `PageQueryAllParams` (+`all` tanpa paginasi).
- Validasi ketat: parameter tak dikenal = 400 (whitelist + forbidNonWhitelisted). Parameter khusus admin ditolak untuk pembeli.
- Tipe ketat lewat `src/utils/query-fields.ts`: `ToInt`, `ToBoolean`, `ToList`, `ToIntList` (daftar dipisah koma: `?status=PAID,PROCESSING`).
- Filter disusun oleh `buildXWhere(query, scope)` per modul (`*-query.ts`); kunci pembeli (`userId`) selalu dipaksa dari token, bukan dari query.
- Urutan lewat `buildOrderBy` (`src/modules/pagination/order-by.ts`): `sortBy` hanya dari daftar putih kolom, selalu ditambah `id` sebagai penentu supaya halaman stabil; kolom yang bisa kosong menaruh kosong di akhir. Urutan turunan (nama, harga, stok produk) lewat SQL id lalu dipotong per halaman.
- Respons: `{ data, meta: { page, perPage, total, totalPages, hasNext, hasPrevious } }` dari `PaginationService.paginate`.

**Dokumentasi API**: anotasi `@openapi` untuk product/stock/commerce ada di berkas `*.openapi.ts` (hanya komentar) di folder modul; skema, parameter, dan respons bersama di `src/swagger-components.ts`. Lihat `/api/docs`.
