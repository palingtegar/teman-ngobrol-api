/**
 * Dokumentasi OpenAPI master data kategori (hanya komentar). Khusus ADMIN dan SUPERADMIN.
 *
 * @openapi
 * /api/v1/categories/admin:
 *   get:
 *     tags: [Categories (admin)]
 *     summary: getAdminCategories - kategori induk (dipaginasi) beserta subkategorinya
 *     description: Pencarian (nama/slug) dan status mencocokkan induk atau salah satu anaknya; induk tetap tampil bila anaknya cocok. `productType=SHARED` = kategori tanpa jenis.
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: productType, in: query, schema: { type: string, enum: [TICKET, DIGITAL_PRODUCT, MERCH, SHARED] } }
 *       - { name: status, in: query, schema: { type: string, enum: [all, active, inactive], default: all } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [order, name, createdAt], default: order } }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *     responses:
 *       200: { description: Halaman kategori, content: { application/json: { schema: { $ref: '#/components/schemas/CategoryTreePage' } } } }
 *
 * /api/v1/categories/admin/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   get:
 *     tags: [Categories (admin)]
 *     summary: getAdminCategory
 *     responses:
 *       200: { description: Kategori, content: { application/json: { schema: { $ref: '#/components/schemas/Category' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/categories:
 *   post:
 *     tags: [Categories (admin)]
 *     summary: createCategory
 *     description: Slug unik (409 `category.slugTaken`). Induk harus kategori level atas dengan jenis sama (400 `category.invalidParent` / `category.typeMismatch`).
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CategoryBody' } } } }
 *     responses:
 *       201: { description: Kategori, content: { application/json: { schema: { $ref: '#/components/schemas/Category' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *
 * /api/v1/categories/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   patch:
 *     tags: [Categories (admin)]
 *     summary: updateCategory
 *     description: Kategori yang punya subkategori tidak bisa dijadikan subkategori (409 `category.hasChildren`). Mengubah jenis induk ikut mengubah jenis subkategorinya.
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CategoryBody' } } } }
 *     responses:
 *       200: { description: Kategori, content: { application/json: { schema: { $ref: '#/components/schemas/Category' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *   delete:
 *     tags: [Categories (admin)]
 *     summary: deleteCategory - hapus lunak
 *     description: Ditolak 409 `category.hasChildren` bila masih punya subkategori. Relasi ke produk dilepas.
 *     responses:
 *       200: { description: Terhapus, content: { application/json: { schema: { $ref: '#/components/schemas/Message' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
export {};
