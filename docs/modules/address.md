# Modul Address & Geo

Lokasi: `src/modules/address/` dan `src/modules/geo/`. Schema: `prisma/schema/address.prisma`.

## Wilayah Indonesia (`Geo`)

Hierarki kode Kemendagri (`Province` → `City` → `District` → `Subdistrict`), di-seed lewat `npm run seed:wilayah` (38 provinsi, 514 kab/kota, 7.285 kecamatan, 83.762 kelurahan/desa).

## Buku Alamat Pengguna (`UserAddress`)

Opsional di manajemen profil user. Mendukung dua peruntukan lewat `enum AddressPurpose`:
- **`DOMICILE`**: alamat domisili / tempat tinggal di profil user (`recipientName` & `recipientPhone` opsional).
- **`SHIPPING`**: alamat pengiriman untuk pesanan fisik / `MERCH` di kemudian hari.

### Aturan Bisnis
- Setiap rute di `/api/v1/addresses` butuh login (`JWT`) dan otomatis dibatasi ke `req.user.id` (user hanya bisa melihat/mengubah alamat miliknya sendiri).
- Maksimal **5 alamat aktif** per user (`MAX_USER_ADDRESSES = 5`, error `address.limitReached`).
- **`isDefault`** berlaku per pasangan `(userId, purpose)` — satu user bisa memiliki 1 alamat utama `DOMICILE` dan 1 alamat utama `SHIPPING` secara terpisah.
- Koordinat (`latitude`, `longitude`) opsional, namun harus dikirim berpasangan (`address.coordinatesPair`).
- Hapus alamat memakai soft delete (`UserAddress.deletedAt`).

### Endpoint
- `GET /api/v1/addresses?purpose=DOMICILE|SHIPPING&search=...`
- `POST /api/v1/addresses`
- `GET /api/v1/addresses/:id`
- `PATCH /api/v1/addresses/:id`
- `DELETE /api/v1/addresses/:id`
