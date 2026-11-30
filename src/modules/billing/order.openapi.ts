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
 *       - { name: orderType, in: query, description: "Daftar dipisah koma: SUBSCRIPTION, PRODUCT, TICKET", schema: { type: string } }
 *       - { name: billingReason, in: query, schema: { type: string } }
 *       - { name: planId, in: query, schema: { type: integer } }
 *       - { name: source, in: query, description: "Sumber pesanan: MANAGED = dibuat admin untuk calon pemilik, SELF = mandiri (checkout sendiri atau perpanjangan sistem)", schema: { type: string, enum: [MANAGED, SELF] } }
 *       - { name: claimed, in: query, description: "Hanya Order lunas (PAID): true = sudah diklaim merchant; false = belum diklaim", schema: { type: boolean } }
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
 *   post:
 *     tags: [Orders (admin)]
 *     summary: createManagedOrder
 *     description: Buat Order INITIAL untuk calon pemilik (pesanan buatan admin). created_by = admin, beneficiary_email = calon pemilik; tanpa voucher; batas bayar 3 hari. Respons memuat `payUrl` (/pay/{publicId}, tanpa login) untuk dikirim ke pemilik. Plan Rp 0 langsung PAID dan kode klaimnya dibuat. Kode klaim hanya terlihat di dashboard.
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/ManagedOrderBody' } } }
 *     responses:
 *       201:
 *         description: Order dan tautan bayar
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - { $ref: '#/components/schemas/OrderDetail' }
 *                 - { type: object, required: [payUrl], properties: { payUrl: { type: string } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { description: Plan atau periode tidak dijual }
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
 * /api/v1/orders/claim-preview:
 *   post:
 *     tags: [Orders]
 *     summary: previewClaim - verifikasi kode klaim + email pemilik sebelum Buat merchant di dashboard (tidak memakai kode)
 *     description: "Email harus cocok dengan calon pemilik Order (Order buatan admin) atau email akun pembeli. Kode salah, belum dibayar, sudah dipakai, atau email tidak cocok -> 409 `merchant.claimCodeInvalid` yang sama. Respons = ringkasan seperti GET /checkout/claimable plus `ownerEmail`, `owner { exists, name, active }`, `freePlanUsed`, `isFreePlan`, `beneficiaryEmail`. Email yang sama juga diwajibkan saat POST /merchants/manage (409 `merchant.claimOwnerMismatch`)."
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [claimCode, email], properties: { claimCode: { type: string, example: "K7M2-9QXA-4RTD" }, email: { type: string, format: email } } } } } }
 *     responses:
 *       200: { description: Ringkasan Order dan status pemilik }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { $ref: '#/components/responses/Conflict' }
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
 *     description: Detail Order dengan baris item, voucher, klaim, riwayat Payment, daftar Invoice, dan linimasa.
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
