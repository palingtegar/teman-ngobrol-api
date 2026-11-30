/**
 * Dokumentasi OpenAPI dashboard Pesanan (hanya komentar). Khusus ADMIN dan SUPERADMIN.
 * Pembeli memakai /checkout. Skema ada di src/swagger-components.ts.
 *
 * @openapi
 * /api/v1/orders:
 *   get:
 *     tags: [Orders (admin)]
 *     summary: getOrders
 *     description: Daftar Order. Filter, urutan, dan paginasi dihitung di API. `search` mencocokkan nomor Order, nama atau email pemesan, atau email akun pembeli.
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: status, in: query, description: "Daftar dipisah koma: PENDING, PAID, EXPIRED, CANCELED", schema: { type: string } }
 *       - { name: orderType, in: query, description: "Daftar dipisah koma: TICKET, DIGITAL_PRODUCT, MERCH", schema: { type: string } }
 *       - { name: source, in: query, description: "Sumber pesanan: MANAGED = dibuat admin, SELF = checkout sendiri", schema: { type: string, enum: [MANAGED, SELF] } }
 *       - { name: createdFrom, in: query, schema: { type: string, format: date-time } }
 *       - { name: createdTo, in: query, schema: { type: string, format: date-time } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [createdAt, total, paidAt], default: createdAt } }
 *       - { name: sortOrder, in: query, schema: { type: string, enum: [asc, desc], default: desc } }
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: take, in: query, schema: { type: integer, default: 10, maximum: 100 } }
 *     responses:
 *       200: { description: Halaman Order, content: { application/json: { schema: { $ref: '#/components/schemas/OrderPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *
 * /api/v1/orders/stats:
 *   get:
 *     tags: [Orders (admin)]
 *     summary: getOrderStats
 *     description: Ringkasan Order untuk Overview dashboard - jumlah per status, per jenis (total, lunas, pendapatan), dan total pendapatan Order PAID.
 *     responses:
 *       200: { description: Ringkasan, content: { application/json: { schema: { $ref: '#/components/schemas/OrderStats' } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *
 * /api/v1/pay/{publicId}:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   get:
 *     tags: [Pay (publik)]
 *     summary: getPayOrder
 *     description: Halaman bayar tanpa login untuk pesanan buatan admin. Hanya ringkasan; tidak memuat kode klaim. Order checkout biasa 404.
 *     security: []
 *     responses:
 *       200: { description: Ringkasan, content: { application/json: { schema: { $ref: '#/components/schemas/PublicPayOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/pay/{publicId}/pay:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   post:
 *     tags: [Pay (publik)]
 *     summary: startPayOrder
 *     description: Pemilik menekan Bayar; membuat percobaan bayar dan tautan DOKU, atau memakai tautan yang masih berlaku. Dibatasi 30 permintaan per 10 menit per IP.
 *     security: []
 *     responses:
 *       200: { description: Ringkasan dengan paymentUrl, content: { application/json: { schema: { $ref: '#/components/schemas/PublicPayOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Order tidak lagi terbuka (lunas, kedaluwarsa, atau dibatalkan) }
 *
 * /api/v1/pay/{publicId}/mock-pay:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   post:
 *     tags: [Pay (publik)]
 *     summary: mockPayOrder
 *     description: Hanya di luar production (404 di production). Mensimulasikan webhook lunas DOKU untuk Payment PENDING terakhir.
 *     security: []
 *     responses:
 *       200: { description: Ringkasan setelah lunas, content: { application/json: { schema: { $ref: '#/components/schemas/PublicPayOrder' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/orders/by-public/{publicId}:
 *   parameters:
 *     - { name: publicId, in: path, required: true, schema: { type: string, format: uuid } }
 *   get:
 *     tags: [Orders (admin)]
 *     summary: getOrderByPublicId
 *     description: Sama dengan getOrder, dicari lewat publicId. Dipakai URL dashboard supaya id urut tidak tampil.
 *     responses:
 *       200: { description: Order, content: { application/json: { schema: { $ref: '#/components/schemas/OrderDetail' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/orders/{id}:
 *   parameters:
 *     - { name: id, in: path, required: true, schema: { type: integer } }
 *   get:
 *     tags: [Orders (admin)]
 *     summary: getOrder
 *     description: Detail Order dengan baris item, voucher, tiket (TICKET), alamat kirim (MERCH), riwayat Payment, daftar Invoice, dan linimasa.
 *     responses:
 *       200: { description: Order, content: { application/json: { schema: { $ref: '#/components/schemas/OrderDetail' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/orders/{id}/cancel:
 *   parameters:
 *     - { name: id, in: path, required: true, schema: { type: integer } }
 *   post:
 *     tags: [Orders (admin)]
 *     summary: cancelOrder
 *     description: Batalkan Order. Hanya PENDING. Payment PENDING menjadi EXPIRED, Invoice ISSUED menjadi VOID, voucher dilepas dan kuota kembali. Tercatat di OrderEvent bersama pelakunya.
 *     responses:
 *       200: { description: Order setelah dibatalkan, content: { application/json: { schema: { $ref: '#/components/schemas/OrderDetail' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Order bukan PENDING }
 *
 * /api/v1/orders/{id}/invoices:
 *   parameters:
 *     - { name: id, in: path, required: true, schema: { type: integer } }
 *   post:
 *     tags: [Orders (admin)]
 *     summary: reissueInvoice
 *     description: Terbit ulang Invoice. Hanya Order PENDING dengan Invoice aktif ISSUED (RENEWAL); yang lama menjadi VOID, yang baru bernomor baru dengan snapshot terbaru. Invoice PAID final dan tidak bisa diterbitkan ulang.
 *     responses:
 *       201: { description: Order dengan Invoice baru, content: { application/json: { schema: { $ref: '#/components/schemas/OrderDetail' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Tidak ada Invoice ISSUED pada Order PENDING }
 */
