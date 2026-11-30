# Modul User

Lokasi: `src/modules/user/`. Prefix route: `/api/v1/users`. Semua endpoint butuh JWT.

| File                           | Tanggung jawab                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `user.router.ts`               | route profil sendiri (`/me*`, didaftarkan sebelum `/:id`) dan route admin                    |
| `user.controller.ts`           | `asyncHandler`, `requireAuthUser`, meneruskan `req.validatedQuery`                           |
| `user.service.ts`              | logika profil, list/filter, hierarki role, revoke sesi, soft delete                          |
| `dto/update-profile.dto.ts`    | `fullName` (opsional, `null` ditolak), `displayName`, `phone` (opsional, `null` = kosongkan) |
| `dto/update-user-admin.dto.ts` | `role`, `status` (opsional, `null` ditolak 400)                                              |
| `dto/get-users.dto.ts`         | pagination + `search`, `role`, `status`, `sortBy` (daftar kolom tertentu)                    |
| `dto/login-history.dto.ts`     | `page`, `take` (1..100)                                                                      |

Semua response user memakai `prismaExclude("User", USER_HIDDEN_FIELDS)` yang membuang `pinHash`, `pinFailedAttempts`, `pinLockedUntil`. `pinPolicy` ikut keluar karena tidak rahasia.

---

## Profil sendiri

```
GET   /users/me                    → user aktif (404 kalau soft-deleted)
PATCH /users/me { fullName?, displayName?, phone?, locale? }
        → locale salah satu SUPPORTED_LOCALES (id, en); null ditolak (lihat docs/i18n.md)
        → field lain (role, email, pinHash, avatarUrl, ...) ditolak 400 oleh validateBody,
          dan service hanya mem-pick empat field itu (lapisan kedua)
        → tidak ada endpoint ganti foto profil (dihapus 8 Nov 2026); kolom `avatarUrl` tetap ada
          dan hanya terisi dari login Google, tampil bila terisi
GET   /users/me/login-history?page&take
        → LoginAttempt milik user: status, failureReason, ipAddress, userAgent, attemptedAt
```

## Admin (role ADMIN atau SUPERADMIN)

```
GET    /users/stats                 → { total, active, inactive, suspended, admins }  (hanya yang tidak soft-deleted)
GET    /users?page&take&sortBy&sortOrder&all&search&role&status
        → search: email / fullName / displayName (case-insensitive)
        → sortBy hanya: createdAt, updatedAt, email, fullName, displayName, role, status
        → take maksimal 100; all=true mengabaikan pagination
        → { data, meta: { page, perPage, total, totalPages, hasNext, hasPrevious } }
GET    /users/:id                   → detail + authProviders (provider, createdAt) + 5 device tepercaya terakhir + 5 sesi aktif terakhir
GET    /users/:id/login-history     → 404 kalau user tidak ada
PATCH  /users/:id { role?, status? }
DELETE /users/:id                   → soft delete
```

`:id` divalidasi `validateIdParam`, nilai non-integer → 400.

## Hierarki role

Rank: USER 0, ADMIN 1, SUPERADMIN 2. Dua aturan di `user.service.ts`:

1. **assertCanManage**: aktor hanya boleh mengubah/menghapus user dengan rank **lebih rendah** dari dirinya. ADMIN hanya bisa mengelola USER. SUPERADMIN bisa mengelola ADMIN dan USER. Tidak ada yang bisa mengelola sesama rank.
2. **assertCanAssignRole**: aktor hanya boleh memberi role dengan rank lebih rendah dari dirinya. ADMIN tidak bisa membuat ADMIN. SUPERADMIN tidak bisa membuat SUPERADMIN lewat API (harus lewat database).

Ditambah: aktor tidak bisa mengubah atau menghapus akunnya sendiri (400).

Pelanggaran → 403.

## Efek samping perubahan status dan role

Di `updateUser`, dalam satu transaksi:

- role berubah → semua sesi aktif user itu direvoke (`ROLE_CHANGED`), karena role di-embed di JWT.
- status berubah ke SUSPENDED atau INACTIVE → semua sesi direvoke (`STATUS_CHANGED`). Refresh berikutnya gagal, login berikutnya 403.
- status kembali ACTIVE → tidak ada revoke.

Access token yang masih hidup tetap berlaku sampai habis (maksimal 1 jam), karena JWT middleware tidak mengecek database. Kalau butuh pemutusan instan, tambahkan cek status user di `JwtMiddleware`.

## Soft delete

`deleteUser`:

- set `deletedAt = now()` dan `status = INACTIVE` (dua lapis: query yang lupa filter `deletedAt` tetap tertahan oleh cek status).
- revoke semua sesi (`ACCOUNT_DELETED`).
- record, email, dan file tidak dihapus.

Konsekuensi:

- Identify untuk email ini langsung masuk mode REGISTER; refresh dan verifikasi OTP/PIN menolak (semua lookup di auth memfilter `deletedAt: null`).
- Email yang sama boleh **daftar ulang**: alur identify → complete mengaktifkan kembali record lama dengan id yang sama, PIN lama dihapus dan device tepercaya dicabut (lihat auth.md). Kalau tidak diinginkan, tolak di `verifyRegisterOtp` saat `existing.deletedAt` terisi.
- Tidak muncul di list, stats, dan detail admin.

## Foto profil

Fitur ganti foto profil dihapus (8 Nov 2026): rute `PATCH /users/me/avatar`, `UserController.updateAvatar`, dan `UserService.updateAvatar` tidak ada lagi, dan `UserController` tidak lagi bergantung pada `UploadService`. Kolom `avatarUrl` di database tidak dimigrasi atau dikosongkan; nilai yang sudah ada (mis. dari Google) tetap dibaca dan ditampilkan.
