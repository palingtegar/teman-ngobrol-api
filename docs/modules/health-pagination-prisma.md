# Modul Pendukung: Health, Pagination, Prisma

## Health

Lokasi: `src/modules/health/health.router.ts`. Di-mount di `/health`, di luar prefix versi, tanpa auth, dilewati rate limiter dan request logger.

```
GET /health
  → SELECT 1 ke database
  → 200 { status: "ok", timestamp, uptime (detik), db: "ok", latencyMs }
  → 503 { status: "error", ..., db: "unreachable" } kalau query gagal
```

Cocok untuk liveness/readiness probe. Tidak ada informasi versi atau env yang bocor.

## Pagination

Lokasi: `src/modules/pagination/`.

`dto/pagination.dto.ts` — `PaginationQueryParams`, base class untuk DTO query list:

| Field       | Default     | Aturan                                                                    |
| ----------- | ----------- | ------------------------------------------------------------------------- |
| `page`      | 1           | integer ≥ 1                                                               |
| `take`      | 5           | integer 1..100                                                            |
| `sortBy`    | `createdAt` | string; subclass sebaiknya membatasi dengan `@IsIn` (lihat `GetUsersDTO`) |
| `sortOrder` | `desc`      | `asc` atau `desc`                                                         |
| `all`       | false       | `"true"` mematikan pagination                                             |

Transform `parseInt` dilakukan sebelum validasi, jadi `page=abc` menjadi NaN dan ditolak `@IsInt`.

`pagination.service.ts` — `generateMeta({ page, take, count })` mengembalikan:

```
{ page, perPage, total, totalPages, hasNext, hasPrevious }
```

`totalPages` minimal 1, aman untuk `take = 0`.

Pola pemakaian di service (lihat `user.service.ts` `getUsers`): hitung `skip = (page - 1) * take`, jalankan `findMany` dan `count` paralel dengan `where` yang sama, kembalikan `{ data, meta }`.

## Prisma

Lokasi: `src/modules/prisma/`.

- `prisma.service.ts` — `PrismaService extends PrismaClient` dengan adapter `@prisma/adapter-pg`. Di-inject ke semua service. Menangani `SIGINT` untuk disconnect.
- `utils.ts` — `prismaExclude(model, fields)` membangun objek `select` dengan semua kolom model kecuali yang disebut. Dipakai untuk membuang kolom PIN (`pinHash`, `pinFailedAttempts`, `pinLockedUntil`) dari response user.
- `src/prisma.ts` (di luar modul) — instance `PrismaClient` terpisah untuk `index.ts` (cleanup job) dan `test/setup.ts`.

Generated client ada di `src/generated/prisma` (bukan `node_modules`), jadi import tipe dan enum dari sana:

```ts
import { Role, UserStatus, Prisma } from "../../generated/prisma/client";
```

Schema berupa folder `prisma/schema/` (dikonfigurasi di `prisma.config.ts`): `schema.prisma` berisi generator dan datasource, model core di `user.prisma`, `auth.prisma`, `upload.prisma`, dan setiap modul bisnis membawa `<module>.prisma` sendiri. Setelah mengubah schema: `npx prisma migrate dev --name <nama>` (migrasi tambahan, jangan reset) lalu `npx prisma generate`. Folder generated masuk git supaya CI dan build tidak perlu generate ulang.
