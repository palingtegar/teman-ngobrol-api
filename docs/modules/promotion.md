# Modul Promotion

Diskon produk dan voucher. Skema: `prisma/schema/promotion.prisma` (migrasi `add_promotion`).
Kode: `src/modules/promotion/`; dipakai oleh checkout di `src/modules/commerce/order/`.

## Dua jenis promosi

| | Diskon | Voucher |
|---|---|---|
| Menempel pada | produk atau varian | tidak ada (dimasukkan pembeli) |
| Dipicu oleh | otomatis saat jadwalnya berlaku | kode |
| Cakupan | target produk/varian | `GLOBAL`, `BRAND`, `CATEGORY`, atau `PRODUCT` |
| Efek | mengubah harga satuan (harga coret di katalog) | memotong baris pesanan, atau ongkir |
| Jenis | `PERCENT`, `FIXED` | `PERCENT`, `FIXED`, `FREE_SHIPPING` |
| Disimpan di pesanan | `OrderItem.discountAmount` + `discountSnapshot` | `OrderItem.voucherAmount`, `Order.voucherCode/voucherSnapshot`, `Order.shippingDiscount` |

Pengelola: ADMIN dan SUPERADMIN (semua rute `/discounts` dan `/vouchers`). Pembeli tidak membaca
promosi langsung: diskon tampil di katalog, voucher dicoba lewat `POST /orders/quote` atau checkout.

## Urutan hitung

Fungsi murni `calculatePrice` (`calculate-price.ts`), dipakai checkout dan quote. Server yang berwenang;
FE hanya menampilkan hasilnya (atau meniru aturan ini persis bila ikut menghitung untuk pratinjau).

1. **Harga dasar** satu unit dari katalog (bundel = jumlah harga isinya).
2. **Diskon produk**: per baris dipilih SATU diskon dengan potongan per unit terbesar (tidak ditumpuk). Seri:
   `priority` lebih besar, lalu `id` lebih kecil. Persen dibulatkan ke terdekat, dibatasi `maxAmount` dan harga unit.
3. **Voucher** (satu per pesanan): dihitung dari baris yang memenuhi cakupan, setelah diskon produk.
   `stackWithDiscount=false` mengeluarkan baris yang sudah didiskon. `minSubtotal` diperiksa terhadap subtotal baris
   yang memenuhi. `PERCENT` dibulatkan ke terdekat; `maxAmount` membatasi; potongan tak melebihi subtotal yang memenuhi.
   Pembagian ke baris memakai metode sisa terbesar, jadi jumlah potongan baris = potongan voucher.
4. **Ongkir**: `FREE_SHIPPING` memotong ongkir, paling banyak sebesar ongkir (dan `maxAmount`).
   *Ongkir saat ini selalu 0 (biaya kirim belum dihitung sistem), jadi voucher ini belum berefek.*

```
subtotal      = jumlah (unitPrice x quantity)                       (kotor)
discountTotal = diskon produk + potongan voucher
lineTotal     = unitPrice x quantity - discountAmount - voucherAmount
grandTotal    = subtotal - discountTotal + shippingTotal - shippingDiscount
```

Invoice menyalin angka ini: `discountTotal` invoice = diskon order + potongan ongkir; `discountAmount` baris invoice =
diskon produk + bagian voucher, sehingga `unitPrice x qty - discountAmount = lineTotal` tetap berlaku.

## Siklus pemakaian voucher (`VoucherRedemption`)

| Kejadian | Status | `Voucher.usedCount` |
|---|---|---|
| Checkout berhasil | `RESERVED` | +1 |
| Order dibayar | `CONSUMED` | tetap |
| Order dibatalkan pembeli/admin sebelum bayar, atau kedaluwarsa (24 jam) | `RELEASED` | -1 |
| Admin membatalkan order yang SUDAH dibayar | tetap `CONSUMED` | tetap |

- Kuota (`usageLimit`) dan jatah per pengguna (`perUserLimit`) dihitung dari `RESERVED` + `CONSUMED`.
- Saat checkout baris voucher dikunci (`FOR UPDATE`) dan kuota diperiksa ulang; urutan kunci selalu stok lalu voucher.
  Teruji: 6 pembeli berebut kuota 1, tepat satu berhasil, tanpa deadlock.
- Mengubah atau menghapus voucher tidak mengubah pesanan lama (snapshot di pesanan).

## Aturan validasi

- Diskon: `PERCENT` 1-100, `FIXED` 1..2.147.483.647; `endsAt` setelah `startsAt`; **target opsional** (diskon adalah
  master data yang boleh dibuat tanpa target, lalu dipasang dari halaman produk atau halaman diskon); target yang
  dikirim harus ada.
- Voucher: kode `[A-Z0-9][A-Z0-9_-]{2,39}` (huruf kecil diubah ke besar), unik termasuk yang terhapus; nilai sesuai jenis
  (`FREE_SHIPPING` = 0); cakupan sesuai target (`BRAND` -> `brandIds`, `CATEGORY` -> `categoryIds`, `PRODUCT` -> `productIds`,
  `GLOBAL` -> kosong; tepat satu jenis target). Cakupan `CATEGORY` **mencakup kategori anak dan cucu**;
  `usageLimit` tidak di bawah `usedCount`; `code` tidak bisa diubah.
- Dua lapis: DTO + service, dan CHECK di DB (lihat migrasi `add_promotion`).
- Hapus = lunak (`deletedAt`, `isActive=false`).

## Endpoint

Pengelola (ADMIN, SUPERADMIN). Daftar bernilai ganda dipisah koma. Query tak dikenal = 400.

| Method | Path | Fungsi |
|---|---|---|
| GET | `/discounts` | `getDiscounts`: `search`, `type[]`, `state[]`, `isActive`, `productId`, `variantId`, `brandId` (target produk/varian brand itu), `createdById`, `deleted`, `createdFrom/To`, `sortBy` (`createdAt\|updatedAt\|startsAt\|endsAt\|priority\|value`), `all`, halaman |
| POST | `/discounts` | `createDiscount` |
| GET / PATCH / DELETE | `/discounts/:id` | `getDiscount`, `updateDiscount`, `deleteDiscount` |
| GET | `/vouchers` | `getVouchers`: `search` (kode/nama), `type[]`, `scope[]`, `state[]`, `isActive`, `brandId` (target brand), `applicableBrandId` (berlaku untuk brand: GLOBAL + target brand/kategori/produk brand), `categoryId`, `productId`, `createdById`, `deleted`, `createdFrom/To`, `sortBy` (`createdAt\|updatedAt\|startsAt\|endsAt\|usedCount\|value\|code`), `all`, halaman |
| POST | `/vouchers` | `createVoucher` |
| GET | `/vouchers/code/:code` | `getVoucherByCode` |
| GET / PATCH / DELETE | `/vouchers/:id` | `getVoucher`, `updateVoucher`, `deleteVoucher` |
| GET | `/vouchers/:id/redemptions` | `getVoucherRedemptions`: `status[]`, `userId`, `order`, `createdFrom/To`, `sortBy` (`createdAt\|amount`) |

`state` = `INACTIVE`, `SCHEDULED`, `RUNNING`, `ENDED` (dihitung dari `isActive`, `startsAt`, `endsAt`).
Memperbarui `productIds`/`variantIds`/`categoryIds` mengganti SELURUH set target. Mengirim array kosong pada diskon
berarti menghapus semua target (diskon tetap ada sebagai master data).

Pembeli:

| Method | Path | Fungsi |
|---|---|---|
| POST | `/orders/quote` | `quoteOrder`: `{ items, voucherCode? }` -> baris, subtotal, diskon, total, status voucher. Tidak menyimpan, tidak menahan stok/voucher. Voucher yang tidak berlaku -> `voucher.applied=false` + `error { code, message }` |
| POST | `/orders` | checkout menerima `voucherCode`; voucher tidak berlaku -> 404 (`promotion.voucherNotFound`) atau 409 |

Kode error voucher: `voucherNotFound` (404), `voucherInactive`, `voucherNotStarted`, `voucherExpired`, `voucherExhausted`,
`voucherUserLimit`, `voucherNotApplicable`, `voucherBelowMinimum` (409).

## Katalog

Setiap varian produk (publik dan admin) membawa `price` (harga dasar), `finalPrice` (setelah diskon yang sedang berlaku)
dan `discount` (`{ id, publicId, name, type, value, amountPerUnit }` atau `null`). Filter dan urutan harga produk tetap
memakai harga dasar.

## Keputusan yang diambil

- Satu diskon per baris (terbesar menang), satu voucher per pesanan.
- Voucher boleh dipakai di atas barang yang sudah didiskon (kecuali `stackWithDiscount=false`).
- Pembulatan persen ke terdekat.
- Diskon per kategori tidak dimodelkan; admin memilih produknya.
- Belum ada: voucher personal (per pembeli / pesanan pertama), kode massal, statistik promosi, pengelola pembeda
  ADMIN vs SUPERADMIN untuk promosi (keduanya boleh semua).

## Tes

- Unit: `calculate-price.spec.ts` (hitungan, pembulatan, pembagian baris, kekekalan total), plus order/invoice/product.
- Integrasi: `test/integration/commerce/promotion.spec.ts` (19 tes): CRUD & daftar, katalog, quote, checkout, siklus
  pemakaian, kuota, perebutan bersamaan, cakupan, `stackWithDiscount`.


## Brand dan kategori bertingkat

Voucher boleh dibatasi ke satu brand (`scope: BRAND`, `brandIds`). Cakupan `CATEGORY` pada kategori induk berlaku untuk
produk di kategori anak dan cucunya. Di daftar admin, `brandId` hanya mencocokkan voucher yang **menargetkan** brand
itu, sedangkan `applicableBrandId` menampilkan voucher yang **berlaku** untuk brand itu: `GLOBAL`, target brand,
target kategori milik brand, dan target produk milik brand. Baris harga (`PriceLineInput`) membawa `brandId` dan `categoryIds` (kategori produk
beserta induknya); `OrderPricingService` menghitung rantai itu dari pohon kategori. Lihat [product.md](product.md).

## Pembaruan 11–12 Nov 2026: satu diskon per produk, voucher untuk produk

- **Satu produk satu diskon aktif pada satu waktu.** Membuat/mengubah diskon aktif ditolak 409 `promotion.discountOverlap` bila ada diskon lain (aktif, belum dihapus, belum berakhir) yang rentang waktunya beririsan dan menyasar produk yang sama, langsung atau lewat variannya. Aturan per produk, bukan per varian. Diskon berurutan (tidak beririsan) boleh. Dicek di `assertNoOverlap` (`discount.service.ts`) hanya saat: dibuat aktif, jadwal berubah, diaktifkan kembali (cek seluruh target), atau ada target BARU (cek target baru saja). Mencabut target tidak pernah ditolak, dan konflik lama pada target yang tidak disentuh tidak memblokir. Data lama yang bentrok tetap dihitung seperti sebelumnya: potongan terbesar menang (`pickDiscount`), `priority` pemutus seri. Potongan tambahan lewat voucher (`stackWithDiscount` per voucher).
- **Filter voucher untuk produk**: `GET /vouchers?applicableProductId=` mengembalikan voucher yang berlaku untuk produk itu: `GLOBAL`, `BRAND` (brand produk), `CATEGORY` (kategori produk termasuk induknya), `PRODUCT`. 404 bila produk tak ada; admin brand hanya untuk produk brand-nya.
- Tes: `promotion.spec` (24).
- **Ganti diskon produk (atomik):** `POST /discounts/:id/replace-product` `{productId}`. Dalam satu transaksi, produk (dan varian-variannya) dicabut dari diskon lain yang aktif, belum berakhir, dan jadwalnya beririsan dengan diskon tujuan, lalu dipasang ke diskon tujuan. Diskon berjadwal berurutan (tidak beririsan) tidak disentuh; idempoten bila produk sudah menjadi target. Guard: `guardDiscountParam` + `guardProductIdBody` (admin brand hanya untuk produk brand-nya). Dipakai tab Diskon produk ("Ganti dengan diskon lain"), menggantikan dua panggilan `PATCH` dari klien yang tidak atomik.

### Diskon per varian (12 Nov 2026)

- **Yang paling spesifik menang.** `pickDiscount`: diskon yang menyasar VARIAN mengalahkan diskon yang menyasar produknya untuk varian itu, walau potongannya lebih kecil (harga khusus varian). Di dalam satu tingkat, potongan terbesar menang (seri: `priority`, lalu id kecil). Tidak ditumpuk.
- **Aturan satu diskon per tingkat.** Satu produk (target produk) dan satu varian (target varian) masing-masing hanya boleh punya satu diskon aktif pada satu waktu. Bentrok = 409 `promotion.discountOverlap` (produk) atau `promotion.discountOverlapVariant` (varian). Diskon varian dan diskon produk tidak saling bentrok. Ini menggantikan aturan 11 Nov yang memeriksa per produk (produk + variannya digabung).
- `POST /discounts/:id/replace-product` kini hanya mencabut target PRODUK yang bentrok (diskon khusus varian tidak disentuh).
- **Baru:** `POST /discounts/:id/replace-variants` `{variantIds[1..200]}`: atomik; varian dicabut dari diskon varian lain yang jadwalnya beririsan, lalu dipasang. Idempoten; 404 bila ada varian tak ditemukan. Guard: `guardDiscountParam` + `guardDiscountBody`.
- Tes: `calculate-price.spec` (2 vektor spesifisitas), `promotion.spec` (diskon varian berdampingan dengan diskon produk, bentrok di varian yang sama, ganti produk vs ganti varian).



## Pembaruan 16 Nov 2026: aturan satu-diskon-per-produk dicabut

Aturan 11–12 Nov ("satu produk satu diskon aktif", 409 `promotion.discountOverlap` dan `promotion.discountOverlapVariant`) **tidak berlaku lagi**. Master data diskon bebas diaktifkan: yang menyesuaikan adalah harga saat dihitung.

- **Membuat, mengubah, dan mengaktifkan kembali diskon tidak pernah ditolak karena target atau jadwal yang beririsan.** `assertNoOverlap` dihapus dari `createDiscount` dan `updateDiscount`; pesan i18n bentrok dihapus.
- **Yang dipakai saat harga dihitung** (`pickDiscount`, tidak berubah): diskon yang menyasar VARIAN mengalahkan diskon produk untuk varian itu; di dalam satu tingkat potongan terbesar menang, seri: `priority` lebih besar lalu `id` lebih kecil; tidak ditumpuk. Menonaktifkan diskon yang menang langsung membuat diskon berikutnya dipakai.
- `replace-product` dan `replace-variants` tetap ada sebagai aksi opsional "jadikan ini satu-satunya" (mencabut target dari diskon aktif lain yang jadwalnya beririsan).
- Tes: `test/integration/commerce/promotion.spec.ts` (aturan lama diganti; tes baru "dua diskon aktif di produk yang sama").
