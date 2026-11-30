# Modul Product, Event & Entitlement

Schema: `prisma/schema/product.prisma`. *(Modul API akan dibangun di atas schema ini).*

## Konsep Unified Product

Semua item yang dijual Teman Ngobrol berada di satu tabel **`Product`** dengan `enum ProductType`:
- **`TICKET`**: event (webinar, talkshow, workshop studi lanjut) → detail jadwal & lokasi di **`EventDetail`** (1-to-1) dan pembicara di **`EventSpeaker`** (terhubung ke `User` role `MENTOR` atau guest speaker eksternal).
- **`DIGITAL_PRODUCT`**: e-book, kelas rekaman, template → file/tautan materi di **`ProductAsset`** (1-to-many).
- **`MERCH`**: merchandise fisik → variasi ukuran/warna, stok, dan `weightGram` di **`ProductVariant`** (pengiriman menyusul).

## Harga & Event Gratis (Diskon 100%)

- Harga dan kuota/stok disimpan di **`ProductVariant`** (setiap `Product` minimal punya 1 variant default).
- Tidak ada cabang logic khusus untuk event gratis: event gratis tetap memiliki `price` dasar lalu dipasang **`Discount` 100%** di `ProductVariant.discountId`, sehingga seluruh checkout tetap lewat satu pipeline `Order → Invoice → Payment`.

## Fulfillment (`Entitlement`)

Saat `Order` berstatus **`PAID`**, sistem menerbitkan **`Entitlement`**:
- Untuk **`TICKET`**: berisi `ticketCode` unik (QR / check-in) dan `checkedInAt`.
- Untuk **`DIGITAL_PRODUCT`**: membuka akses unduh `ProductAsset` di dashboard user.
