/**
 * Dokumentasi OpenAPI untuk alamat outlet dan wilayah (hanya komentar).
 * Rute /addresses khusus ADMIN (merchant miliknya) dan SUPERADMIN. Skema ada di
 * src/swagger-components.ts.
 *
 * @openapi
 * /api/v1/addresses:
 *   get:
 *     tags: [Addresses (admin)]
 *     summary: getAddresses - alamat outlet milik satu merchant
 *     parameters:
 *       - { name: merchantId, in: query, required: true, schema: { type: integer } }
 *       - { $ref: '#/components/parameters/Page' }
 *       - { $ref: '#/components/parameters/Take' }
 *       - { $ref: '#/components/parameters/SortOrder' }
 *       - { name: all, in: query, schema: { type: boolean } }
 *       - { name: outletId, in: query, schema: { type: integer } }
 *       - { name: search, in: query, schema: { type: string }, description: "Jalan" }
 *       - { name: isActive, in: query, schema: { type: boolean }, description: "Status outlet" }
 *       - { name: sortBy, in: query, schema: { type: string, enum: [street, outletName, createdAt, updatedAt], default: createdAt } }
 *     responses:
 *       200: { description: Halaman alamat, content: { application/json: { schema: { $ref: '#/components/schemas/AddressPage' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *   post:
 *     tags: [Addresses (admin)]
 *     summary: createAddress - satu outlet satu alamat; koordinat wajib; radius notifikasi bawaan 200 m
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/AddressCreateBody' } } } }
 *     responses:
 *       201: { description: Alamat dibuat, content: { application/json: { schema: { $ref: '#/components/schemas/Address' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: Outlet sudah punya alamat }
 *
 * /api/v1/addresses/{id}:
 *   get:
 *     tags: [Addresses (admin)]
 *     summary: getAddress
 *     parameters:
 *       - { $ref: '#/components/parameters/IdPath' }
 *     responses:
 *       200: { description: Alamat, content: { application/json: { schema: { $ref: '#/components/schemas/Address' } } } }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   patch:
 *     tags: [Addresses (admin)]
 *     summary: updateAddress
 *     parameters:
 *       - { $ref: '#/components/parameters/IdPath' }
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/AddressUpdateBody' } } } }
 *     responses:
 *       200: { description: Alamat diubah, content: { application/json: { schema: { $ref: '#/components/schemas/Address' } } } }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     tags: [Addresses (admin)]
 *     summary: deleteAddress - hapus alamat (outlet tetap)
 *     parameters:
 *       - { $ref: '#/components/parameters/IdPath' }
 *     responses:
 *       200: { description: Terhapus, content: { application/json: { schema: { $ref: '#/components/schemas/Message' } } } }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/geo/resolve:
 *   get:
 *     tags: [Geo]
 *     summary: resolveRegion - nama wilayah dari Google Maps ke id rantai wilayah kita (pengisi awal form alamat)
 *     description: "Nama dinormalkan (huruf kecil, tanpa awalan Kota/Kabupaten/Kecamatan/Kelurahan/Desa; alias DKI Jakarta dan DI Yogyakarta). Awalan Kota atau Kabupaten membedakan jenis kab/kota. `district` dan `subdistrict` boleh beberapa kandidat dipisah `|`. Berhenti di tingkat pertama yang tidak cocok persis atau ganda; sisanya null."
 *     parameters:
 *       - { name: province, in: query, schema: { type: string } }
 *       - { name: city, in: query, schema: { type: string } }
 *       - { name: district, in: query, schema: { type: string } }
 *       - { name: subdistrict, in: query, schema: { type: string } }
 *     responses:
 *       200: { description: "`{ provinceId, cityId, districtId, subdistrictId }`, masing-masing boleh null" }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *
 * /api/v1/geo/provinces:
 *   get:
 *     tags: [Geo]
 *     summary: getProvinces - tingkat pertama dropdown berantai
 *     parameters:
 *       - { name: search, in: query, schema: { type: string } }
 *     responses:
 *       200: { description: Daftar provinsi, content: { application/json: { schema: { type: array, items: { $ref: '#/components/schemas/Place' } } } } }
 *
 * /api/v1/geo/cities:
 *   get:
 *     tags: [Geo]
 *     summary: getCities - kabupaten/kota dalam satu provinsi
 *     parameters:
 *       - { name: provinceId, in: query, required: true, schema: { type: integer } }
 *       - { name: search, in: query, schema: { type: string } }
 *     responses:
 *       200: { description: Daftar kabupaten/kota, content: { application/json: { schema: { type: array, items: { $ref: '#/components/schemas/Place' } } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/geo/districts:
 *   get:
 *     tags: [Geo]
 *     summary: getDistricts - kecamatan dalam satu kabupaten/kota
 *     parameters:
 *       - { name: cityId, in: query, required: true, schema: { type: integer } }
 *       - { name: search, in: query, schema: { type: string } }
 *     responses:
 *       200: { description: Daftar kecamatan, content: { application/json: { schema: { type: array, items: { $ref: '#/components/schemas/Place' } } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *
 * /api/v1/geo/subdistricts:
 *   get:
 *     tags: [Geo]
 *     summary: getSubdistricts - kelurahan/desa dalam satu kecamatan
 *     parameters:
 *       - { name: districtId, in: query, required: true, schema: { type: integer } }
 *       - { name: search, in: query, schema: { type: string } }
 *     responses:
 *       200: { description: Daftar kelurahan/desa, content: { application/json: { schema: { type: array, items: { $ref: '#/components/schemas/Place' } } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
