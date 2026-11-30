/**
 * Dokumentasi OpenAPI untuk checkout plan (hanya komentar). Semua rute butuh login;
 * Order hanya bisa diakses pembuatnya (dan OWNER merchant yang mengklaimnya) (akun lain mendapat 404). Pembeli belum perlu
 * punya merchant. Skema ada di src/swagger-components.ts.
 *
 * @openapi
 * /api/v1/checkout/preview:
 *   post:
 *     tags: [Checkout]
 *     summary: previewCheckout
 *     description: Hitung harga (diskon berjalan dan voucher) tanpa menulis apa pun.
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutBody' } } } }
 *     responses:
 *       200: { description: Rincian harga, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutPreview' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/checkout:
 *   post:
 *     tags: [Checkout]
 *     summary: createCheckout
 *     description: "Buat Order INITIAL berstatus PENDING dengan satu OrderItem (bayar paling lama 1 jam) dan Payment attempt 1 beserta tautan bayar. Identitas pemesan (nama, email, nomor HP) wajib dan disalin ke Order. Voucher dipesan (RESERVED) dan kuotanya ditahan sampai lunas atau Order kedaluwarsa. Total Rp 0: Order langsung PAID dan Invoice Rp 0 terbit, tanpa Payment."
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutCreateBody' } } } }
 *     responses:
 *       201: { description: Order dibuat, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutOrder' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/checkout/mine:
 *   get:
 *     tags: [Checkout]
 *     summary: getMyOrders
 *     description: "Pesanan milik pengguna, terbaru dulu: yang ia buat sebagai pembeli. canPay dan canClaim dihitung di API."
 *     parameters:
 *       - { name: status, in: query, description: "Daftar dipisah koma: PENDING, PAID, EXPIRED, CANCELED", schema: { type: string } }
 *       - { name: orderType, in: query, description: "Daftar dipisah koma: SUBSCRIPTION, PRODUCT, TICKET", schema: { type: string } }
 *       - { name: merchant, in: query, description: "Slug merchant: hanya pesanan merchant itu (riwayat tagihan di konsol)", schema: { type: string } }
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: take, in: query, schema: { type: integer, default: 10, maximum: 100 } }
 *     responses:
 *       200: { description: Halaman pesanan, content: { application/json: { schema: { $ref: '#/components/schemas/MyOrderPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *
 * /api/v1/checkout/mine/{publicId}:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   get:
 *     tags: [Checkout]
 *     summary: getMyOrder
 *     description: Detail satu pesanan milik pengguna (pembeli, atau OWNER merchant pemiliknya). Pesanan orang lain 404. Pembayaran tanpa referensi penyedia, Invoice tanpa yang dibatalkan, linimasa tanpa pelaku.
 *     responses:
 *       200: { description: Detail pesanan, content: { application/json: { schema: { $ref: '#/components/schemas/MyOrderDetail' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/checkout/claimable:
 *   get:
 *     tags: [Checkout]
 *     summary: getClaimableOrders
 *     description: "Order INITIAL lunas milik pengguna yang belum dipakai membuat merchant (terlama dulu). Pilih satu untuk `orderPublicId` di POST /merchants. Tiap baris membawa `status`, rincian harga (`subtotal`, `discountAmount`, `voucherAmount`, `total`, `currency`), `periodIfClaimedNow` ({ start, end }; end null = tanpa batas, periode sebenarnya mulai saat klaim), dan `benefits` ([{ key, name, value }] dari jenis kuota bertanda tampil di kartu; value null = tak terbatas)."
 *     responses:
 *       200: { description: Daftar Order, content: { application/json: { schema: { type: array, items: { $ref: '#/components/schemas/ClaimableOrder' } } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *
 * /api/v1/checkout/{publicId}:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   get:
 *     tags: [Checkout]
 *     summary: getCheckoutOrder
 *     description: Order PENDING yang lewat batas bayar menjadi EXPIRED saat dibaca dan voucher dilepas.
 *     responses:
 *       200: { description: Order, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/checkout/voucher-preview:
 *   post:
 *     tags: [Checkout]
 *     summary: previewVoucher
 *     description: Cek kode voucher terhadap calon pesanan dari kartu beli (event / merch) sebelum register atau checkout. Harga dari varian saat ini; kuota tidak ditahan. Error sama dengan pemasangan voucher, ditambah `checkout.voucherWrongType` dan `checkout.voucherNotForProduct`.
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherPreviewBody' } } } }
 *     responses:
 *       200: { description: Ringkasan harga dengan voucher, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherPreview' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/checkout/{publicId}/voucher:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   put:
 *     tags: [Checkout]
 *     summary: attachCheckoutVoucher
 *     description: Pasang voucher ke Order PENDING yang belum memakai voucher; total dihitung ulang dan tautan bayar lama diganti (Payment lama EXPIRED, percobaan baru).
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherCodeBody' } } } }
 *     responses:
 *       200: { description: Order, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutOrder' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Order tidak PENDING atau sudah memakai voucher }
 *   delete:
 *     tags: [Checkout]
 *     summary: detachCheckoutVoucher
 *     description: Lepas voucher; kuotanya kembali.
 *     responses:
 *       200: { description: Order, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Order tidak PENDING }
 *
 * /api/v1/checkout/{publicId}/pay:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   post:
 *     tags: [Checkout]
 *     summary: startCheckoutPayment
 *     description: Buat Payment PENDING dan tautan bayar dari penyedia (sementara MockGateway; DOKU menyusul).
 *     responses:
 *       200: { description: Order dengan paymentUrl, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Order tidak PENDING atau sudah lewat batas bayar }
 *
 * /api/v1/checkout/{publicId}/mock-pay:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   post:
 *     tags: [Checkout]
 *     summary: mockPayCheckout
 *     description: Simulasi lunas, hanya di luar production (404 di production). Idempoten.
 *     responses:
 *       200: { description: Order, content: { application/json: { schema: { $ref: '#/components/schemas/CheckoutOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
