/**
 * Dokumentasi OpenAPI untuk diskon dan voucher (hanya komentar).
 * Rute /discounts dan /vouchers khusus ADMIN dan SUPERADMIN. Daftar bernilai ganda
 * dipisah koma. Skema ada di src/swagger-components.ts.
 *
 * @openapi
 * /api/v1/discounts:
 *   get:
 *     tags: [Discounts (admin)]
 *     summary: getDiscounts
 *     parameters:
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { $ref: '#/components/parameters/CreatedFrom' }
 *       - { $ref: '#/components/parameters/CreatedTo' }
 *       - { name: all, in: query, schema: { type: boolean } }
 *       - { name: search, in: query, schema: { type: string }, description: "Nama diskon" }
 *       - { name: type, in: query, style: form, explode: false, schema: { type: array, items: { type: string, enum: [PERCENT, FIXED] } } }
 *       - { name: target, in: query, style: form, explode: false, schema: { type: array, items: { type: string, enum: [TICKET, DIGITAL_PRODUCT, MERCH] } }, description: "Jenis produk sasaran diskon" }
 *       - { name: state, in: query, style: form, explode: false, schema: { type: array, items: { $ref: '#/components/schemas/PromotionState' } } }
 *       - { name: isActive, in: query, schema: { type: boolean } }
 *       - { name: createdById, in: query, schema: { type: integer } }
 *       - { name: deleted, in: query, schema: { type: string, enum: [exclude, include, only], default: exclude } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [createdAt, updatedAt, startsAt, endsAt, value], default: createdAt } }
 *     responses:
 *       200: { description: Halaman diskon, content: { application/json: { schema: { $ref: '#/components/schemas/DiscountPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *   post:
 *     tags: [Discounts (admin)]
 *     summary: createDiscount
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/DiscountCreateBody' } } } }
 *     responses:
 *       201: { description: Diskon dibuat, content: { application/json: { schema: { $ref: '#/components/schemas/Discount' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/discounts/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   get:
 *     tags: [Discounts (admin)]
 *     summary: getDiscount
 *     responses:
 *       200: { description: Diskon, content: { application/json: { schema: { $ref: '#/components/schemas/Discount' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   patch:
 *     tags: [Discounts (admin)]
 *     summary: updateDiscount
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/DiscountUpdateBody' } } } }
 *     responses:
 *       200: { description: Diskon terbaru, content: { application/json: { schema: { $ref: '#/components/schemas/Discount' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     tags: [Discounts (admin)]
 *     summary: deleteDiscount - hapus lunak
 *     description: Hapus lunak; semua varian yang memakai diskon ini dilepas sehingga harganya kembali normal.
 *     responses:
 *       200: { description: Terhapus, content: { application/json: { schema: { $ref: '#/components/schemas/Message' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/discounts/{id}/targets:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   patch:
 *     tags: [Discounts (admin)]
 *     summary: updateDiscountTargets - pasang (`attach`) atau lepas (`detach`) diskon pada varian produk
 *     description: Satu varian hanya punya satu diskon; memasang di varian yang memakai diskon lain langsung mengganti. Jenis produk varian harus sama dengan `target` diskon (400 `promotion.targetMismatch`); varian tidak ada 404 `promotion.variantNotFound`. Diskon tayang di katalog selama berjalan (aktif dan di dalam jadwal).
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/DiscountTargetsBody' } } } }
 *     responses:
 *       200: { description: Diskon terbaru beserta sasarannya, content: { application/json: { schema: { $ref: '#/components/schemas/Discount' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/promotions/overview:
 *   get:
 *     tags: [Promotions (admin)]
 *     summary: getPromotionOverview - ringkasan status diskon & voucher, pemakaian, dan potongan di pesanan lunas
 *     responses:
 *       200: { description: Ringkasan, content: { application/json: { schema: { $ref: '#/components/schemas/PromotionOverview' } } } }
 *
 * /api/v1/products/admin:
 *   get:
 *     tags: [Products (admin)]
 *     summary: getProducts - pemilih produk & varian untuk promosi
 *     parameters:
 *       - { name: type, in: query, required: true, schema: { type: string, enum: [TICKET, DIGITAL_PRODUCT, MERCH] } }
 *       - { name: search, in: query, schema: { type: string }, description: "Judul atau slug" }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [createdAt, title], default: createdAt } }
 *     responses:
 *       200: { description: Halaman produk, content: { application/json: { schema: { $ref: '#/components/schemas/ProductOptionPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *
 * /api/v1/vouchers:
 *   get:
 *     tags: [Vouchers (admin)]
 *     summary: getVouchers
 *     parameters:
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { $ref: '#/components/parameters/CreatedFrom' }
 *       - { $ref: '#/components/parameters/CreatedTo' }
 *       - { name: all, in: query, schema: { type: boolean } }
 *       - { name: search, in: query, schema: { type: string }, description: "Kode (mengandung) atau nama" }
 *       - { name: type, in: query, style: form, explode: false, schema: { type: array, items: { type: string, enum: [PERCENT, FIXED] } } }
 *       - { name: target, in: query, style: form, explode: false, schema: { type: array, items: { type: string, enum: [TICKET, DIGITAL_PRODUCT, MERCH] } } }
 *       - { name: productId, in: query, schema: { type: integer }, description: "Voucher yang berlaku untuk produk ini: jenis sama dan tanpa batasan produk atau produk ini termasuk batasannya" }
 *       - { name: state, in: query, style: form, explode: false, schema: { type: array, items: { $ref: '#/components/schemas/PromotionState' } } }
 *       - { name: isActive, in: query, schema: { type: boolean } }
 *       - { name: createdById, in: query, schema: { type: integer } }
 *       - { name: deleted, in: query, schema: { type: string, enum: [exclude, include, only], default: exclude } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [createdAt, updatedAt, startsAt, endsAt, usedCount, value, code], default: createdAt } }
 *     responses:
 *       200: { description: Halaman voucher, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *   post:
 *     tags: [Vouchers (admin)]
 *     summary: createVoucher
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherCreateBody' } } } }
 *     responses:
 *       201: { description: Voucher dibuat, content: { application/json: { schema: { $ref: '#/components/schemas/Voucher' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *
 * /api/v1/vouchers/code/{code}:
 *   get:
 *     tags: [Vouchers (admin)]
 *     summary: getVoucherByCode - tanpa peka huruf; termasuk yang sudah dihapus
 *     parameters:
 *       - { name: code, in: path, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Voucher, content: { application/json: { schema: { $ref: '#/components/schemas/Voucher' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/vouchers/{id}/redemptions:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   get:
 *     tags: [Vouchers (admin)]
 *     summary: getVoucherRedemptions - riwayat pemakaian voucher
 *     description: Satu baris per tagihan yang memakai voucher, beserta pembeli dan statusnya. Baris demo dengan `usedCount` tanpa redemption tidak muncul.
 *     parameters:
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { name: all, in: query, schema: { type: boolean } }
 *       - { name: search, in: query, schema: { type: string }, description: "Email atau nama pembeli" }
 *       - { name: status, in: query, style: form, explode: false, schema: { type: array, items: { type: string, enum: [RESERVED, CONSUMED, RELEASED] } } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [createdAt, discountAmount], default: createdAt } }
 *     responses:
 *       200: { description: Halaman riwayat, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherRedemptionPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/vouchers/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   get:
 *     tags: [Vouchers (admin)]
 *     summary: getVoucher
 *     responses:
 *       200: { description: Voucher, content: { application/json: { schema: { $ref: '#/components/schemas/Voucher' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   patch:
 *     tags: [Vouchers (admin)]
 *     summary: updateVoucher - kode tetap
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/VoucherUpdateBody' } } } }
 *     responses:
 *       200: { description: Voucher terbaru, content: { application/json: { schema: { $ref: '#/components/schemas/Voucher' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     tags: [Vouchers (admin)]
 *     summary: deleteVoucher - hapus lunak; kode tetap tercadangkan
 *     responses:
 *       200: { description: Terhapus, content: { application/json: { schema: { $ref: '#/components/schemas/Message' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
