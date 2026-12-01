/**
 * Dokumentasi OpenAPI kampus (hanya komentar). Showcase & halaman kampus publik;
 * master data khusus ADMIN dan SUPERADMIN.
 *
 * @openapi
 * /api/v1/campuses/showcase:
 *   get:
 *     tags: [Campuses]
 *     summary: getCampusShowcase - logo kampus aktif dikelompokkan per benua
 *     description: Urutan benua tetap (NORTH_AMERICA, EUROPE, ASIA, OCEANIA, AFRICA, SOUTH_AMERICA); benua tanpa kampus aktif tidak dikirim. Dalam satu benua urut `order`, lalu nama.
 *     parameters:
 *       - { name: perContinent, in: query, schema: { type: integer, minimum: 1, maximum: 50, default: 24 } }
 *     responses:
 *       200: { description: Showcase, content: { application/json: { schema: { $ref: '#/components/schemas/CampusShowcase' } } } }
 *
 * /api/v1/campuses/{slug}:
 *   get:
 *     tags: [Campuses]
 *     summary: getCampusBySlug - profil kampus aktif
 *     parameters:
 *       - { name: slug, in: path, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Kampus, content: { application/json: { schema: { $ref: '#/components/schemas/CampusPublic' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/campuses/admin:
 *   get:
 *     tags: [Campuses (admin)]
 *     summary: getAdminCampuses - master data kampus (dipaginasi)
 *     description: Pencarian mencocokkan nama, nama singkat, slug, atau kota.
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *       - { name: continent, in: query, schema: { type: string, enum: [ASIA, EUROPE, NORTH_AMERICA, SOUTH_AMERICA, AFRICA, OCEANIA] } }
 *       - { name: status, in: query, schema: { type: string, enum: [all, active, inactive], default: all } }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [order, name, countryCode, createdAt], default: order } }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *     responses:
 *       200: { description: Halaman kampus, content: { application/json: { schema: { $ref: '#/components/schemas/CampusAdminPage' } } } }
 *
 * /api/v1/campuses/admin/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   get:
 *     tags: [Campuses (admin)]
 *     summary: getAdminCampus
 *     responses:
 *       200: { description: Kampus, content: { application/json: { schema: { $ref: '#/components/schemas/CampusAdmin' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/campuses:
 *   post:
 *     tags: [Campuses (admin)]
 *     summary: createCampus
 *     description: Slug unik (409 `campus.slugTaken`). `articleId` harus artikel type CAMPUS (400 `campus.articleNotFound` / `campus.articleTypeMismatch`) dan belum dipakai kampus lain (409 `campus.articleTaken`). `countryCode` dibesarkan otomatis.
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CampusBody' } } } }
 *     responses:
 *       201: { description: Kampus, content: { application/json: { schema: { $ref: '#/components/schemas/CampusAdmin' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *
 * /api/v1/campuses/{id}:
 *   parameters:
 *     - { $ref: '#/components/parameters/IdPath' }
 *   patch:
 *     tags: [Campuses (admin)]
 *     summary: updateCampus
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CampusBody' } } } }
 *     responses:
 *       200: { description: Kampus, content: { application/json: { schema: { $ref: '#/components/schemas/CampusAdmin' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *   delete:
 *     tags: [Campuses (admin)]
 *     summary: deleteCampus - hapus lunak
 *     description: Tautan artikel dilepas.
 *     responses:
 *       200: { description: Terhapus, content: { application/json: { schema: { $ref: '#/components/schemas/Message' } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
export {};
