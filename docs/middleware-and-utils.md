# Middleware dan Util

## Middleware (`src/middleware/`)

| File                              | Ekspor                                                   | Fungsi                                                                                                                                                                          |
| --------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jwt.middleware.ts`               | `JwtMiddleware.verifyToken(secret)`                      | Ambil token dari `Authorization: Bearer` atau cookie `accessToken`. HS256. 401 "No token provided" / "Token expired" / "Invalid token". Isi `req.user = { id, role, familyId }` |
|                                   | `JwtMiddleware.verifyTokenOptional(secret)`              | Sama, tapi lanjut tanpa `req.user` kalau token tidak ada atau invalid                                                                                                           |
| `role.middleware.ts`              | `requireRole(...roles)`                                  | 403 kalau `req.user.role` tidak ada di daftar. Dipasang setelah `verifyToken`                                                                                                   |
| `validation.middleware.ts`        | `validateBody(DTO)`                                      | `plainToInstance` + `validate` dengan `whitelist` dan `forbidNonWhitelisted`. Field asing → 400. Hasil menimpa `req.body`                                                       |
| `validate-query.middleware.ts`    | `validateQuery(DTO)`                                     | Sama untuk query string. Hasil di `req.validatedQuery`                                                                                                                          |
| `validate-id-param.middleware.ts` | `validateIdParam(name = "id")`                           | `req.params[name]` harus `^\d+$`, selain itu 400                                                                                                                                |
| `upload.middleware.ts`            | `uploadSingle(field)`, `requireFile`, `validateFileType` | multer memory storage, batas ukuran, daftar MIME, cek magic bytes                                                                                                               |
| `error.middleware.ts`             | `errorMiddleware`                                        | Terakhir di pipeline. Map Prisma error, teruskan `ApiError`, sembunyikan error lain di balik pesan generik, log semua                                                           |

Urutan yang disarankan di route: auth → role → id param → query/body → controller.

## Util (`src/utils/`)

| File                  | Ekspor                                                 | Fungsi                                                                                                |
| --------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `api-error.ts`        | `ApiError(key, status, params?)`                       | Error dengan status HTTP. Satu-satunya error yang pesannya sampai ke client                           |
| `async-handler.ts`    | `asyncHandler(fn)`                                     | Bungkus handler async, rejection → `next(err)`                                                        |
| `auth-request.ts`     | `requireAuthUser(req)`                                 | Kembalikan `req.user` atau lempar 401. Pengganti `req.user!`                                          |
| `auth-response.ts`    | `setAuthCookies`, `sendAuthResult`, `clearAuthCookies` | Kirim token sebagai cookie (web) atau body (mobile). Refresh cookie di-scope ke path yang diberikan   |
| `client-platform.ts`  | `isMobileClient(req)`                                  | `true` kalau header `x-client-platform: mobile`                                                       |
| `optional-field.ts`   | `OptionalNotNull()`, `OptionalNullable()`              | Dekorator `ValidateIf` untuk field opsional body. Yang pertama menolak `null`, yang kedua menerimanya |
| `display-name.ts`     | `getFirstName(fullName)`                               | Kata pertama dari nama, untuk `displayName` default                                                   |
| `parse-user-agent.ts` | `parseUserAgent(ua, ip)`                               | Ringkasan browser/OS/IP untuk email perangkat baru                                                    |
| `logger.ts`           | `logger` (pino)                                        | Level dari `LOG_LEVEL`. pino-pretty di non-production                                                 |
| `session-cleanup.ts`  | `startSessionCleanup(prisma)`                          | Job 24 jam: hapus sesi expired atau revoked > 30 hari                                                 |

## Konfigurasi (`src/config.ts`)

`env()` mem-validasi `process.env` dengan class-validator dan melempar saat variabel wajib kosong. Dipanggil di banyak tempat saat runtime, jadi env yang berubah setelah start tidak ikut. Tambah variabel baru sebagai properti kelas `EnvConfig` dengan dekorator `@IsOptional()`/`@IsNotEmpty()`.

## Tipe global (`src/types/express.d.ts`)

`Request` ditambah `user?: JwtPayload` dan `validatedQuery?: unknown`. Kalau menambah middleware yang menaruh data di request, deklarasikan di sini.

## Helper test (`test/`)

| File                       | Fungsi                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `setup.ts`                 | Integration: `prisma db push` di `beforeAll`, truncate semua tabel `public` di `beforeEach`, disconnect di `afterAll`    |
| `context.ts`               | `createMockContext()` → `mockDeep<PrismaClient>()` untuk unit test service                                               |
| `dto-null.ts`              | `describeDtoNull({ Nama: { dto, rejectsNull, acceptsNull } })` menghasilkan test bahwa `null` ditolak/diterima per field |
| `fixtures/user.fixture.ts` | `mockUser(overrides)`, `mockUsers(n)`                                                                                    |
| `integration/helpers.ts`   | `API`, `MOBILE` header, `installMailSpy()` + `mailbox.lastCode`, `seedUser()`, `login()`, `registerViaApi()`             |
