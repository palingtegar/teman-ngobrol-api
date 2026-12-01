/**
 * Dokumentasi OpenAPI artikel (hanya komentar). Daftar & baca publik untuk type
 * ARTICLE yang terbit; pengelolaan khusus ADMIN dan SUPERADMIN.
 *
 * Terbit = status PUBLISHED, atau SCHEDULED yang `publishScheduledAt`-nya sudah lewat.
 * Isi ditulis sebagai dokumen Tiptap (`bodyJson`); API memvalidasi lalu merender
 * HTML `body` (URL gambar/tautan hanya http(s), path relatif, mailto, anchor).
 *
 * @openapi
 * /api/v1/articles:
 *   get:
 *     tags: [Articles]
 *     summary: getArticles - artikel terbit (type ARTICLE), terbaru dulu
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: campus, in: query, description: Slug kampus yang dibahas, schema: { type: string } }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *     responses:
 *       200: { description: Halaman artikel, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleCardPage' } } } }
 *   post:
 *     tags: [Articles (admin)]
 *     summary: createArticle
 *     description: >-
 *       `type` tidak bisa diubah setelah dibuat. Type CAMPUS memakai `campusId`
 *       (409 `article.campusTaken` bila kampus sudah punya artikel profil); type
 *       ARTICLE memakai `campusIds` (400 `article.typeFieldMismatch` bila tertukar).
 *       SCHEDULED wajib `publishScheduledAt` (400 `article.scheduleRequired`).
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleCreateBody' } } } }
 *     responses:
 *       201: { description: Artikel, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleAdmin' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *
 * /api/v1/articles/{slug}:
 *   get:
 *     tags: [Articles]
 *     summary: getArticleBySlug - baca artikel terbit (type ARTICLE)
 *     parameters:
 *       - { name: slug, in: path, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Artikel, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleRead' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/articles/admin:
 *   get:
 *     tags: [Articles (admin)]
 *     summary: getAdminArticles - semua artikel (belum dihapus)
 *     description: Pencarian mencocokkan judul, slug, atau nama kampus (type CAMPUS).
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: type, in: query, schema: { type: string, enum: [ARTICLE, CAMPUS] } }
 *       - { name: status, in: query, schema: { type: string, enum: [DRAFT, NEED_REVIEW, SCHEDULED, PUBLISHED, ARCHIVED] } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [updatedAt, publishedAt, createdAt, title], default: updatedAt } }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *     responses:
 *       200: { description: Halaman artikel, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleAdminPage' } } } }
 *
 * /api/v1/articles/admin/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   get:
 *     tags: [Articles (admin)]
 *     summary: getAdminArticle - detail untuk editor
 *     responses:
 *       200: { description: Artikel, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleAdmin' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/articles/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   patch:
 *     tags: [Articles (admin)]
 *     summary: updateArticle
 *     description: Aturan sama dengan createArticle. `campusIds` dikirim = mengganti seluruh daftar; `campusId` null = lepas dari kampus.
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleUpdateBody' } } } }
 *     responses:
 *       200: { description: Artikel, content: { application/json: { schema: { $ref: '#/components/schemas/ArticleAdmin' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *   delete:
 *     tags: [Articles (admin)]
 *     summary: deleteArticle - hapus lunak
 *     description: Tautan ke halaman kampus dilepas. Slug tetap terpakai.
 *     responses:
 *       200: { description: Terhapus, content: { application/json: { schema: { $ref: '#/components/schemas/Message' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
export {};
