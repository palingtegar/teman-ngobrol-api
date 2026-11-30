// Komponen OpenAPI bersama (skema, parameter, respons) untuk modul merchant dan
// promotion. Rute mereferensikannya lewat `$ref: '#/components/...'` di blok
// `@openapi` pada masing-masing *.router.ts. Disusun dengan helper kecil supaya
// ringkas dan konsisten; bentuk mengikuti respons API yang sebenarnya.

type Schema = Record<string, unknown>;

const str = (extra: Schema = {}): Schema => ({ type: "string", ...extra });
const int = (extra: Schema = {}): Schema => ({ type: "integer", ...extra });
const bool = (extra: Schema = {}): Schema => ({ type: "boolean", ...extra });
const date = (extra: Schema = {}): Schema => ({
  type: "string",
  format: "date-time",
  ...extra,
});
const nullable = (s: Schema): Schema => ({ ...s, nullable: true });
const arr = (items: Schema): Schema => ({ type: "array", items });
const ref = (name: string): Schema => ({
  $ref: `#/components/schemas/${name}`,
});
const enumOf = (values: string[], extra: Schema = {}): Schema => ({
  type: "string",
  enum: values,
  ...extra,
});
const obj = (
  properties: Record<string, Schema>,
  required: string[] = [],
  extra: Schema = {},
): Schema => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
  ...extra,
});
/** Respons berhalaman: { data: [...], meta }. */
const page = (item: string): Schema =>
  obj({ data: arr(ref(item)), meta: ref("PaginationMeta") }, ["data", "meta"]);

export const swaggerParameters = {
  Page: {
    name: "page",
    in: "query",
    schema: int({ minimum: 1, default: 1 }),
    description: "Nomor halaman.",
  },
  Take: {
    name: "take",
    in: "query",
    schema: int({ minimum: 1, maximum: 100, default: 10 }),
    description: "Jumlah baris per halaman.",
  },
  SortOrder: {
    name: "sortOrder",
    in: "query",
    schema: enumOf(["asc", "desc"]),
    description: "Arah urutan. Bawaan bergantung pada daftar.",
  },
  CreatedFrom: {
    name: "createdFrom",
    in: "query",
    schema: date(),
    description: "Dibuat pada atau setelah waktu ini (ISO 8601).",
  },
  CreatedTo: {
    name: "createdTo",
    in: "query",
    schema: date(),
    description: "Dibuat pada atau sebelum waktu ini (ISO 8601).",
  },
  Search: {
    name: "search",
    in: "query",
    schema: str({ maxLength: 100 }),
    description: "Pencarian teks (mengandung, tanpa peka huruf).",
  },
  IdPath: {
    name: "id",
    in: "path",
    required: true,
    schema: int({ minimum: 1, maximum: 2147483647 }),
  },
  PublicIdPath: {
    name: "publicId",
    in: "path",
    required: true,
    schema: str({ format: "uuid" }),
  },
};

const errorResponse = (description: string, schema = "ApiError") => ({
  description,
  content: { "application/json": { schema: ref(schema) } },
});

export const swaggerResponses = {
  BadRequest: errorResponse(
    "Input tidak valid (kunci `errors` bila dari validasi DTO)",
    "ValidationError",
  ),
  Unauthorized: errorResponse("Belum login atau token tidak valid"),
  Forbidden: errorResponse("Peran tidak diizinkan"),
  NotFound: errorResponse(
    "Tidak ditemukan (juga untuk data milik pengguna lain)",
  ),
  Conflict: errorResponse(
    "Bertentangan dengan keadaan saat ini (stok, status, duplikat, dst.)",
  ),
};

export const swaggerSchemas: Record<string, Schema> = {
  ApiError: obj(
    {
      code: str({ description: "Kunci katalog i18n, mis. product.notFound" }),
      message: str({ description: "Pesan sesuai Accept-Language" }),
    },
    ["code", "message"],
  ),
  ValidationError: obj(
    {
      code: str({ example: "VALIDATION_ERROR" }),
      message: str(),
      errors: arr(
        obj({ field: str(), code: str(), message: str() }, [
          "field",
          "message",
        ]),
      ),
    },
    ["code", "message", "errors"],
  ),
  PaginationMeta: obj(
    {
      page: int(),
      perPage: int(),
      total: int(),
      totalPages: int(),
      hasNext: bool(),
      hasPrevious: bool(),
    },
    ["page", "perPage", "total", "totalPages", "hasNext", "hasPrevious"],
  ),
  Message: obj({ message: str() }, ["message"]),

  // ---------------------------------------------------------------- produk
  MerchantRef: obj({ id: int(), slug: str(), name: nullable(str()) }, [
    "id",
    "slug",
  ]),
  Merchant: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      slug: str({
        description: "Stabil; dipakai di URL dan iklan, tidak bisa diubah",
      }),
      name: nullable(str()),
      description: nullable(str()),
      sortOrder: int(),
      isActive: bool(),
    },
    ["id", "slug", "isActive"],
  ),
  MerchantAdmin: {
    allOf: [
      ref("Merchant"),
      obj({
        translations: arr(
          obj({ locale: str(), name: str(), description: nullable(str()) }),
        ),
        createdAt: date(),
        updatedAt: date(),
        deletedAt: nullable(date()),
        // Ringkasan dihitung dari outlet dan anggota; ada di daftar dan detail
        // (tidak ada di respons buat/ubah).
        outletCount: int(),
        activeOutletCount: int(),
        addressedOutletCount: int({
          description: "Outlet yang sudah beralamat",
        }),
        cities: arr(str()),
        memberCount: int({ description: "Pengguna unik yang menjadi anggota" }),
        memberRoles: obj({ OWNER: int(), MANAGER: int(), STAFF: int() }),
        ownerCount: int(),
        owners: arr(obj({ id: int(), name: str(), email: str() })),
      }),
    ],
  },
  MerchantAdminDetail: {
    allOf: [
      ref("MerchantAdmin"),
      obj({
        outlets: arr(
          obj({
            id: int(),
            name: str(),
            isActive: bool(),
            timezone: str(),
            address: nullable(
              obj({
                street: str(),
                notes: nullable(str()),
                postalCode: nullable(str()),
                subdistrict: str(),
                district: str(),
                city: str(),
                province: str(),
                latitude: nullable({ type: "number" }),
                longitude: nullable({ type: "number" }),
                notifyRadiusM: int(),
              }),
            ),
          }),
        ),
        members: arr(
          obj({
            id: int(),
            role: str({ enum: ["OWNER", "MANAGER", "STAFF"] }),
            user: obj({ id: int(), name: str(), email: str() }),
            outlet: nullable(obj({ id: int(), name: str() })),
          }),
        ),
      }),
    ],
  },
  MerchantDetail: {
    allOf: [ref("Merchant"), obj({})],
  },
  Place: obj({ id: int(), code: str(), name: str() }, ["id", "code", "name"]),
  Address: obj(
    {
      id: int(),
      outletId: int(),
      outlet: obj(
        {
          id: int(),
          publicId: str({ format: "uuid" }),
          name: str(),
          isActive: bool(),
        },
        ["id", "publicId", "name", "isActive"],
      ),
      street: str(),
      notes: nullable(str()),
      postalCode: nullable(str()),
      latitude: nullable({ type: "number", minimum: -90, maximum: 90 }),
      longitude: nullable({ type: "number", minimum: -180, maximum: 180 }),
      notifyRadiusM: int({
        minimum: 50,
        maximum: 5000,
        description: "Jarak (meter) dari lokasi yang memicu notifikasi",
      }),
      subdistrict: ref("Place"),
      district: ref("Place"),
      city: ref("Place"),
      province: ref("Place"),
      createdAt: date(),
      updatedAt: date(),
    },
    [
      "id",
      "outletId",
      "outlet",
      "street",
      "latitude",
      "longitude",
      "notifyRadiusM",
      "subdistrict",
      "district",
      "city",
      "province",
    ],
  ),
  AddressPage: page("Address"),
  AddressCreateBody: obj(
    {
      outletId: int({ description: "Satu outlet hanya punya satu alamat" }),
      street: str({ maxLength: 500 }),
      notes: nullable(str({ maxLength: 500 })),
      postalCode: nullable(str({ pattern: "^\\d{5}$" })),
      subdistrictId: int({
        description: "Kelurahan/desa dari /geo/subdistricts",
      }),
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      notifyRadiusM: int({ minimum: 50, maximum: 5000, default: 200 }),
    },
    ["outletId", "street", "subdistrictId"],
  ),
  AddressUpdateBody: obj(
    {
      street: str({ maxLength: 500 }),
      notes: nullable(str({ maxLength: 500 })),
      postalCode: nullable(str({ pattern: "^\\d{5}$" })),
      subdistrictId: int(),
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      notifyRadiusM: int({ minimum: 50, maximum: 5000 }),
    },
    [],
    {
      description:
        "`outletId` tidak bisa diubah. Latitude dan longitude dikirim berpasangan.",
    },
  ),
  MerchantPage: page("Merchant"),
  MerchantAdminPage: page("MerchantAdmin"),
  MerchantCreateBody: obj(
    {
      slug: str({
        pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
        description: "`manage` dan `mine` dicadangkan",
      }),
      sortOrder: int(),
      isActive: bool(),
      translations: {
        ...arr(
          obj(
            {
              locale: str(),
              name: str(),
              description: nullable(str({ maxLength: 500 })),
            },
            ["locale", "name"],
          ),
        ),
        minItems: 1,
        description: "Terjemahan `id` wajib",
      },
      ownerEmail: str({
        format: "email",
        description:
          "Pengguna yang menjadi OWNER; harus sudah punya akun aktif",
      }),
      outlet: obj(
        {
          name: str(),
          timezone: str({ description: "IANA; bawaan Asia/Jakarta" }),
          address: obj(
            {
              street: str(),
              notes: nullable(str()),
              postalCode: nullable(str({ pattern: "^\\d{5}$" })),
              subdistrictId: int(),
              latitude: { type: "number", minimum: -90, maximum: 90 },
              longitude: { type: "number", minimum: -180, maximum: 180 },
              notifyRadiusM: int({ minimum: 50, maximum: 5000 }),
            },
            ["street", "subdistrictId"],
          ),
        },
        ["name", "address"],
      ),
    },
    ["slug", "translations", "ownerEmail", "outlet"],
  ),
  PlanLimits: {
    type: "object",
    description:
      "Kuota paket: kunci = jenis kuota aktif (GET /plans/limits), nilai bilangan bulat atau null (tak terbatas)",
    additionalProperties: nullable(int({ minimum: 0 })),
  },
  PlanLimitDefinition: obj(
    {
      id: int(),
      key: str({ pattern: "^[a-z][a-z0-9_]{1,39}$" }),
      name: str({ description: "Sesuai bahasa request" }),
      description: str(),
      showOnCard: bool(),
      isBuiltin: bool({
        description: "Dibaca kode: tidak bisa dihapus atau dinonaktifkan",
      }),
      isActive: bool(),
      sortOrder: int(),
      translations: arr(
        obj({ locale: str(), name: str(), description: str() }),
      ),
      plansUsing: int({
        description: "Jumlah paket yang punya nilai kunci ini",
      }),
    },
    ["id", "key", "name", "showOnCard", "isBuiltin", "isActive"],
  ),
  PlanLimitDefinitionCreateBody: obj(
    {
      key: str({ pattern: "^[a-z][a-z0-9_]{1,39}$" }),
      translations: {
        ...arr(
          obj({ locale: str(), name: str(), description: str() }, [
            "locale",
            "name",
          ]),
        ),
        minItems: 1,
        description: "Terjemahan `id` wajib",
      },
      showOnCard: bool(),
      isActive: bool(),
      sortOrder: int(),
    },
    ["key", "translations"],
  ),
  PlanLimitDefinitionUpdateBody: obj({
    translations: arr(
      obj({ locale: str(), name: str(), description: str() }, [
        "locale",
        "name",
      ]),
    ),
    showOnCard: bool(),
    isActive: bool(),
    sortOrder: int(),
  }),
  PlanDiscountInfo: obj({
    id: int(),
    name: nullable(str()),
    type: enumOf(["PERCENT", "FIXED"]),
    value: int(),
    maxAmount: nullable(int()),
    startsAt: nullable(date()),
    endsAt: nullable(date()),
    state: ref("PromotionState"),
  }),
  PlanPricePublic: obj(
    {
      intervalMonths: int({ minimum: 1 }),
      amount: int({
        minimum: 0,
        description: "Harga yang dibayar (setelah diskon bila ada)",
      }),
      isActive: bool(),
      listAmount: nullable(
        int({
          description: "Harga normal; terisi hanya bila ada diskon berjalan",
        }),
      ),
      discount: nullable(
        obj({
          name: nullable(str()),
          type: enumOf(["PERCENT", "FIXED"]),
          value: int(),
          endsAt: nullable(date()),
        }),
      ),
    },
    ["intervalMonths", "amount", "listAmount", "discount"],
  ),
  PlanPrice: obj(
    {
      id: int(),
      intervalMonths: int({ minimum: 1 }),
      amount: int({ minimum: 0, description: "Harga normal (sebelum diskon)" }),
      isActive: bool(),
      discount: nullable(ref("PlanDiscountInfo")),
    },
    ["id", "intervalMonths", "amount", "isActive", "discount"],
  ),
  PlanTranslation: obj(
    {
      locale: str(),
      description: str({ maxLength: 300 }),
      tag: str({ maxLength: 60 }),
    },
    ["locale"],
  ),
  PlanPublic: obj(
    {
      code: str(),
      name: str(),
      rank: int(),
      description: str({
        description:
          "Teks pemasaran sesuai bahasa request; kosong bila belum diisi",
      }),
      tag: str({ description: "Label kartu, mis. Paling hemat" }),
      isFeatured: bool({ description: "Disorot di homepage" }),
      limits: ref("PlanLimits"),
      prices: arr(ref("PlanPricePublic")),
    },
    ["code", "name", "rank", "limits", "prices"],
  ),
  PlanAdmin: obj(
    {
      id: int(),
      code: str(),
      name: str(),
      rank: int(),
      isCustom: bool(),
      isActive: bool(),
      isFeatured: bool(),
      sortOrder: int(),
      translations: arr(ref("PlanTranslation")),
      limits: ref("PlanLimits"),
      prices: arr(ref("PlanPrice")),
      activeSubscriptions: int({
        description: "Jumlah langganan berjalan (TRIALING, ACTIVE, PAST_DUE)",
      }),
      updatedAt: str({ format: "date-time" }),
    },
    [
      "id",
      "code",
      "name",
      "rank",
      "isCustom",
      "isActive",
      "sortOrder",
      "limits",
      "prices",
      "activeSubscriptions",
      "updatedAt",
    ],
  ),
  PlanUpdateBody: obj({
    name: str({ maxLength: 100 }),
    isActive: bool(),
    isFeatured: bool(),
    sortOrder: int(),
    translations: {
      ...arr(ref("PlanTranslation")),
      minItems: 1,
      description: "Menggantikan seluruh teks pemasaran; bahasa `id` wajib",
    },
    limits: {
      ...ref("PlanLimits"),
      description:
        "Menggantikan seluruh kuota paket. Kunci yang tidak dikirim atau null = tak terbatas; kunci di luar daftar ditolak 400",
    },
  }),
  PlanCreateBody: obj(
    {
      code: str({ pattern: "^[A-Z][A-Z0-9_]{1,31}$" }),
      name: str({ minLength: 1, maxLength: 100 }),
      rank: int({ minimum: 0, maximum: 1000 }),
      sortOrder: int({ description: "Kosong = di urutan terakhir" }),
      isCustom: bool(),
      isActive: bool(),
      isFeatured: bool(),
      translations: arr(ref("PlanTranslation")),
      limits: ref("PlanLimits"),
      prices: arr(
        obj(
          {
            intervalMonths: int({ minimum: 1, maximum: 120 }),
            amount: int({ minimum: 0 }),
            isActive: bool(),
          },
          ["intervalMonths", "amount"],
        ),
      ),
    },
    ["code", "name", "rank", "limits", "prices"],
  ),
  PlanPricesBody: obj(
    {
      prices: {
        ...arr(
          obj(
            {
              intervalMonths: int({ minimum: 1, maximum: 120 }),
              amount: int({ minimum: 0, description: "Rupiah bulat" }),
              isActive: bool(),
            },
            ["intervalMonths", "amount"],
          ),
        ),
        maxItems: 12,
        description:
          "Mengganti seluruh harga paket; periode yang tidak dikirim dihapus",
      },
    },
    ["prices"],
  ),
  SlugCheck: obj(
    {
      slug: str(),
      available: bool(),
      suggestions: { ...arr(str()), maxItems: 3 },
    },
    ["slug", "available", "suggestions"],
  ),
  MerchantSelfCreateBody: obj(
    {
      name: str({ maxLength: 100 }),
      orderPublicId: str({
        format: "uuid",
        description:
          "Wajib. publicId Order INITIAL lunas milik pengguna (dari GET /checkout/claimable); plan FREE memakai Order Rp 0 dari checkout",
      }),
      slug: str({
        pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
        maxLength: 100,
        description:
          "Pilihan dari saran `slug-check`. Tanpa ini slug dibuat dari nama dengan akhiran -2, -3, dan seterusnya bila bentrok; bila diisi dan terpakai: 409",
      }),
      country: str({
        pattern: "^[A-Za-z]{2}$",
        description: "Kode negara ISO 3166-1 alfa-2, mis. ID",
      }),
      outlet: obj(
        {
          name: str({ maxLength: 100 }),
          timezone: str({ description: "IANA; bawaan Asia/Jakarta" }),
          address: obj(
            {
              street: str(),
              notes: nullable(str()),
              postalCode: nullable(str({ pattern: "^\\d{5}$" })),
              subdistrictId: int(),
              latitude: { type: "number", minimum: -90, maximum: 90 },
              longitude: { type: "number", minimum: -180, maximum: 180 },
              notifyRadiusM: int({ minimum: 50, maximum: 5000 }),
            },
            ["street", "subdistrictId"],
          ),
        },
        ["name", "address"],
      ),
    },
    ["name", "country", "outlet", "orderPublicId"],
  ),
  OutletAddressView: obj(
    {
      street: str(),
      notes: nullable(str()),
      postalCode: nullable(str()),
      subdistrictId: int(),
      latitude: nullable({ type: "number" }),
      longitude: nullable({ type: "number" }),
      notifyRadiusM: int(),
    },
    ["street", "subdistrictId", "latitude", "longitude", "notifyRadiusM"],
  ),
  OutletAdmin: obj(
    {
      id: int(),
      publicId: str(),
      name: str(),
      timezone: str(),
      isActive: bool(),
      sortOrder: int(),
      address: nullable(ref("OutletAddressView")),
    },
    ["id", "publicId", "name", "timezone", "isActive", "sortOrder", "address"],
  ),
  OutletCreateBody: obj(
    {
      name: str({ maxLength: 100 }),
      timezone: str({ description: "IANA; bawaan Asia/Jakarta" }),
      sortOrder: int(),
      address: obj(
        {
          street: str(),
          notes: nullable(str()),
          postalCode: nullable(str({ pattern: "^\\d{5}$" })),
          subdistrictId: int(),
          latitude: { type: "number", minimum: -90, maximum: 90 },
          longitude: { type: "number", minimum: -180, maximum: 180 },
          notifyRadiusM: int({ minimum: 50, maximum: 5000 }),
        },
        ["street", "subdistrictId"],
      ),
    },
    ["name", "address"],
  ),
  OutletUpdateBody: obj({
    name: str({ maxLength: 100 }),
    timezone: str(),
    sortOrder: int(),
    isActive: bool(),
    address: obj({
      street: str(),
      notes: nullable(str()),
      postalCode: nullable(str({ pattern: "^\\d{5}$" })),
      subdistrictId: int(),
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      notifyRadiusM: int({ minimum: 50, maximum: 5000 }),
    }),
  }),
  MerchantUpdateBody: obj(
    {
      sortOrder: int(),
      isActive: bool(),
      translations: {
        ...arr(
          obj({ locale: str(), name: str(), description: nullable(str()) }, [
            "locale",
            "name",
          ]),
        ),
        minItems: 1,
      },
    },
    [],
    { description: "`slug` tidak bisa diubah." },
  ),
  PromotionState: enumOf(["INACTIVE", "SCHEDULED", "RUNNING", "ENDED"], {
    description:
      "INACTIVE dimatikan; SCHEDULED belum mulai; RUNNING berlaku; ENDED lewat endsAt",
  }),
  Discount: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      target: enumOf(["PLAN"], {
        description:
          "Jenis sasaran: PLAN = harga paket (PRODUCT dan lainnya menyusul)",
      }),
      name: nullable(str()),
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({ description: "PERCENT: 1-100; FIXED: Rupiah per unit" }),
      maxAmount: nullable(int({ description: "Batas potongan per unit" })),
      startsAt: nullable(date()),
      endsAt: nullable(date()),
      isActive: bool(),
      targets: arr(
        obj({
          priceId: int(),
          planId: int(),
          planCode: str(),
          planName: str(),
          intervalMonths: int(),
          amount: int(),
        }),
      ),
      state: ref("PromotionState"),
      translations: arr(obj({ locale: str(), name: str() })),
      createdById: nullable(int()),
      createdAt: date(),
      updatedAt: date(),
      deletedAt: nullable(date()),
    },
    ["id", "type", "value", "state"],
  ),
  DiscountPage: page("Discount"),
  DiscountTargetsBody: obj({
    attach: {
      ...arr(int({ minimum: 1 })),
      description: "Id harga paket (PlanPrice.id) yang dipasangi diskon",
    },
    detach: {
      ...arr(int({ minimum: 1 })),
      description: "Id harga paket yang dilepas dari diskon ini",
    },
    replace: bool({
      description: "true: ganti diskon lain yang sudah terpasang",
    }),
  }),
  DiscountCreateBody: obj(
    {
      target: enumOf(["PLAN"], {
        default: "PLAN",
        description: "Tidak bisa diubah setelah dibuat",
      }),
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({ minimum: 1 }),
      maxAmount: nullable(int({ minimum: 1 })),
      startsAt: nullable(date()),
      endsAt: nullable(date({ description: "Harus setelah startsAt" })),
      isActive: bool(),
      translations: {
        ...arr(obj({ locale: str(), name: str() }, ["locale", "name"])),
        minItems: 1,
        description: "Terjemahan `id` wajib",
      },
    },
    ["type", "value", "translations"],
  ),
  DiscountUpdateBody: obj(
    {
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({ minimum: 1 }),
      maxAmount: nullable(int({ minimum: 1 })),
      startsAt: nullable(date()),
      endsAt: nullable(date()),
      isActive: bool(),
      translations: {
        ...arr(obj({ locale: str(), name: str() }, ["locale", "name"])),
        minItems: 1,
      },
    },
    [],
  ),
  Voucher: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      code: str({ description: "Huruf besar; tidak bisa diubah" }),
      target: enumOf(["PLAN"], {
        description: "Jenis sasaran; PLAN = semua plan berbayar",
      }),
      name: nullable(str()),
      description: nullable(str()),
      terms: nullable(
        str({ description: "Catatan syarat tambahan; hanya informasi" }),
      ),
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({
        description: "PERCENT: 1-100; FIXED: Rupiah",
      }),
      maxAmount: nullable(int()),
      minSubtotal: nullable(
        int({
          description: "Subtotal Order minimum (setelah Discount)",
        }),
      ),
      usageLimit: nullable(int()),
      usedCount: int({ description: "Pemakaian yang ditahan + final" }),
      perUserLimit: int({ description: "Batas pakai per akun pembeli" }),
      stackWithDiscount: bool({
        description: "false: tidak berlaku bila harga plan memakai Discount",
      }),
      startsAt: nullable(date()),
      endsAt: nullable(date()),
      isActive: bool(),
      state: ref("PromotionState"),
      translations: arr(
        obj({
          locale: str(),
          name: str(),
          description: nullable(str()),
          terms: nullable(str({ maxLength: 1000 })),
        }),
      ),
      createdById: nullable(int()),
      createdAt: date(),
      updatedAt: date(),
      deletedAt: nullable(date()),
    },
    [
      "id",
      "code",
      "type",
      "value",
      "usedCount",
      "perUserLimit",
      "stackWithDiscount",
      "isActive",
      "state",
      "createdAt",
    ],
  ),
  VoucherPage: page("Voucher"),
  VoucherRedemption: obj(
    {
      id: int(),
      status: enumOf(["RESERVED", "CONSUMED", "RELEASED"], {
        description:
          "RESERVED: ditahan di Order PENDING; CONSUMED: lunas; RELEASED: dikembalikan (dilepas atau kedaluwarsa)",
      }),
      discountAmount: int({
        description: "Potongan yang disalin saat dipasang",
      }),
      releaseReason: nullable(
        str({ description: "DETACHED, EXPIRED, atau CANCELED bila RELEASED" }),
      ),
      createdAt: date(),
      updatedAt: date(),
      user: obj({ id: int(), email: str(), fullName: nullable(str()) }, [
        "id",
        "email",
      ]),
      order: obj(
        {
          publicId: str({ format: "uuid" }),
          orderNo: str({ description: "ORD-TAHUN-urut 6 digit" }),
          status: enumOf(["PENDING", "PAID", "EXPIRED", "CANCELED"]),
          subtotal: int(),
          discountAmount: int(),
          total: int(),
          intervalMonths: int(),
          paidAt: nullable(date()),
          plan: nullable(obj({ code: str(), name: str() }, ["code", "name"])),
        },
        ["publicId", "orderNo", "status", "total"],
      ),
    },
    ["id", "status", "discountAmount", "createdAt", "user", "order"],
  ),
  VoucherRedemptionPage: page("VoucherRedemption"),
  VoucherCreateBody: obj(
    {
      code: str({
        pattern: "^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$",
        description: "Disimpan huruf besar; unik",
      }),
      target: enumOf(["PLAN"], {
        default: "PLAN",
        description: "Tidak bisa diubah setelah dibuat",
      }),
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({ minimum: 0 }),
      maxAmount: nullable(int({ minimum: 1 })),
      minSubtotal: nullable(int({ minimum: 0 })),
      usageLimit: nullable(int({ minimum: 1 })),
      perUserLimit: int({ minimum: 1, maximum: 1000, default: 1 }),
      stackWithDiscount: bool({ default: true }),
      startsAt: nullable(date()),
      endsAt: nullable(date()),
      isActive: bool(),
      translations: {
        ...arr(
          obj(
            {
              locale: str(),
              name: str(),
              description: nullable(str()),
              terms: nullable(str({ maxLength: 1000 })),
            },
            ["locale", "name"],
          ),
        ),
        minItems: 1,
        description: "Terjemahan `id` wajib",
      },
    },
    ["code", "type", "translations"],
  ),
  VoucherUpdateBody: obj(
    {
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({ minimum: 0 }),
      maxAmount: nullable(int({ minimum: 1 })),
      minSubtotal: nullable(int({ minimum: 0 })),
      usageLimit: nullable(
        int({ minimum: 1, description: "Tidak boleh di bawah usedCount" }),
      ),
      perUserLimit: int(),
      stackWithDiscount: bool(),
      startsAt: nullable(date()),
      endsAt: nullable(date()),
      isActive: bool(),
      translations: {
        ...arr(
          obj(
            {
              locale: str(),
              name: str(),
              description: nullable(str()),
              terms: nullable(str({ maxLength: 1000 })),
            },
            ["locale", "name"],
          ),
        ),
        minItems: 1,
      },
    },
    [],
  ),
  CheckoutBody: obj(
    {
      planCode: str({ maxLength: 32, description: "Kode plan, mis. STARTER" }),
      intervalMonths: int({ minimum: 1, maximum: 120 }),
      voucherCode: str({
        maxLength: 40,
        description: "Kode voucher (opsional); huruf kecil diubah ke besar",
      }),
    },
    ["planCode", "intervalMonths"],
  ),
  CheckoutCreateBody: obj(
    {
      planCode: str({ maxLength: 32, description: "Kode plan, mis. STARTER" }),
      intervalMonths: int({ minimum: 1, maximum: 120 }),
      voucherCode: str({
        maxLength: 40,
        description: "Kode voucher (opsional); tidak untuk plan FREE",
      }),
      buyerName: str({ minLength: 2, maxLength: 100 }),
      buyerEmail: str({ format: "email", maxLength: 254 }),
      buyerPhone: str({
        pattern: "^\\+?[0-9]{8,15}$",
        description:
          "Spasi dan tanda hubung dibuang; mis. 081234567890 atau +6281234567890",
      }),
    },
    ["planCode", "intervalMonths", "buyerName", "buyerEmail", "buyerPhone"],
  ),
  VoucherCodeBody: obj({ voucherCode: str({ maxLength: 40 }) }, [
    "voucherCode",
  ]),
  CheckoutPreview: obj(
    {
      plan: obj({ code: str(), name: str() }, ["code", "name"]),
      intervalMonths: int(),
      subtotal: int({ description: "Harga normal plan (Rupiah)" }),
      discountAmount: int({ description: "Potongan Discount yang berjalan" }),
      voucherCode: nullable(str()),
      voucherAmount: int({ description: "Potongan voucher" }),
      total: int(),
    },
    [
      "plan",
      "intervalMonths",
      "subtotal",
      "discountAmount",
      "voucherAmount",
      "total",
    ],
  ),
  OrderListItem: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      orderNo: str({ description: "ORD-TAHUN-urut 6 digit" }),
      orderType: enumOf(["SUBSCRIPTION", "PRODUCT", "TICKET"]),
      billingReason: nullable(
        enumOf(["INITIAL", "RENEWAL", "UPGRADE_PRORATA"]),
      ),
      status: enumOf(["PENDING", "PAID", "EXPIRED", "CANCELED"]),
      claimCode: nullable(
        str({
          description:
            "Kode klaim XXXX-XXXX-XXXX untuk membuat merchant dari Order ini; ada setelah Order INITIAL lunas. Hanya di dashboard (ADMIN, SUPERADMIN).",
        }),
      ),
      beneficiaryEmail: nullable(
        str({
          description:
            "Calon pemilik untuk Order buatan admin; kosong untuk Order checkout biasa",
        }),
      ),
      source: enumOf(["MANAGED", "SELF"]),
      buyer: obj(
        {
          name: nullable(str()),
          email: nullable(str()),
          phone: nullable(str()),
          user: nullable(
            obj({ id: int(), email: str(), fullName: nullable(str()) }, [
              "id",
              "email",
              "fullName",
            ]),
          ),
        },
        ["name", "email", "phone", "user"],
      ),
      item: nullable(
        obj(
          {
            type: enumOf(["SUBSCRIPTION", "PRODUCT", "TICKET"]),
            code: nullable(
              str({ description: "Kode plan; kosong untuk barang dan tiket" }),
            ),
            name: str({ description: "Nama plan, barang, atau tiket" }),
            quantity: int(),
            intervalMonths: nullable(
              int({ description: "Periode dalam bulan; hanya SUBSCRIPTION" }),
            ),
          },
          ["type", "code", "name", "quantity", "intervalMonths"],
        ),
      ),
      total: int(),
      currency: str({ example: "IDR" }),
      lastPayment: nullable(
        obj(
          {
            method: enumOf([
              "MANUAL_TRANSFER",
              "GATEWAY_CHECKOUT",
              "CARD_AUTO_DEBIT",
            ]),
            status: enumOf(["PENDING", "CONFIRMED", "FAILED", "EXPIRED"]),
            attempts: int(),
          },
          ["method", "status", "attempts"],
        ),
      ),
      invoice: nullable(
        obj({ invoiceNo: str(), status: enumOf(["ISSUED", "PAID", "VOID"]) }, [
          "invoiceNo",
          "status",
        ]),
      ),
      merchant: nullable(
        obj({ id: int(), slug: str(), name: str() }, ["id", "slug", "name"]),
      ),
      createdAt: date(),
      dueAt: date(),
      paidAt: nullable(date()),
    },
    [
      "id",
      "publicId",
      "orderNo",
      "orderType",
      "billingReason",
      "status",
      "claimCode",
      "beneficiaryEmail",
      "source",
      "buyer",
      "item",
      "total",
      "currency",
      "lastPayment",
      "invoice",
      "merchant",
      "createdAt",
      "dueAt",
      "paidAt",
    ],
  ),
  AdminCustomerItem: obj(
    {
      id: int({ description: "Id MerchantCustomer" }),
      customer: obj(
        {
          id: str({ format: "uuid" }),
          name: nullable(str()),
          displayName: nullable(str()),
          fullName: nullable(str()),
          email: nullable(str()),
          phone: nullable(str()),
          birthDate: nullable(date()),
        },
        [
          "id",
          "name",
          "displayName",
          "fullName",
          "email",
          "phone",
          "birthDate",
        ],
      ),
      merchant: obj({ id: int(), slug: str(), name: str() }, [
        "id",
        "slug",
        "name",
      ]),
      status: str({
        description: "Status MerchantCustomer, mis. ACTIVE atau BLOCKED",
      }),
      notes: nullable(str()),
      joinedAt: date(),
    },
    ["id", "customer", "merchant", "status", "notes", "joinedAt"],
  ),
  AdminCustomerPage: page("AdminCustomerItem"),
  OrderPage: page("OrderListItem"),
  ManagedOrderBody: obj(
    {
      planCode: str({ maxLength: 32, description: "Kode plan, mis. STARTER" }),
      intervalMonths: int({ minimum: 1, maximum: 120 }),
      beneficiaryEmail: str({
        format: "email",
        maxLength: 254,
        description: "Calon pemilik; disimpan huruf kecil",
      }),
      beneficiaryName: str({ minLength: 2, maxLength: 100 }),
      beneficiaryPhone: str({ pattern: "^\\+?[0-9]{8,15}$" }),
    },
    ["planCode", "intervalMonths", "beneficiaryEmail"],
  ),
  PublicPayOrder: obj(
    {
      publicId: str({ format: "uuid" }),
      orderNo: str(),
      status: enumOf(["PENDING", "PAID", "EXPIRED", "CANCELED"]),
      plan: nullable(obj({ code: str(), name: str() }, ["code", "name"])),
      intervalMonths: int(),
      subtotal: int(),
      discountAmount: int(),
      total: int(),
      currency: str(),
      dueAt: date(),
      paidAt: nullable(date()),
      beneficiary: nullable(
        str({ description: "Email calon pemilik, disamarkan: p***@domain" }),
      ),
      claimed: bool(),
      paymentUrl: nullable(
        str({ description: "Tautan bayar aktif; kosong sampai Bayar ditekan" }),
      ),
    },
    [
      "publicId",
      "orderNo",
      "status",
      "plan",
      "intervalMonths",
      "subtotal",
      "discountAmount",
      "total",
      "currency",
      "dueAt",
      "paidAt",
      "beneficiary",
      "claimed",
      "paymentUrl",
    ],
  ),
  OrderDetail: {
    description:
      "OrderListItem ditambah rincian: subtotal, diskon, voucher, pajak, baris item, klaim, riwayat Payment, daftar Invoice, dan linimasa OrderEvent.",
    allOf: [
      { $ref: "#/components/schemas/OrderListItem" },
      obj(
        {
          subtotal: int(),
          discountAmount: int(),
          voucherAmount: int(),
          taxAmount: int(),
          voucher: nullable(
            obj(
              {
                code: str(),
                status: nullable(enumOf(["RESERVED", "CONSUMED", "RELEASED"])),
                amount: int(),
              },
              ["code", "status", "amount"],
            ),
          ),
          items: arr(
            obj(
              {
                id: int(),
                itemType: enumOf(["SUBSCRIPTION", "PRODUCT", "TICKET"]),
                name: str(),
                planCode: nullable(str()),
                intervalMonths: int(),
                quantity: int(),
                unitPrice: int(),
                discountAmount: int(),
                lineTotal: int(),
                subscriptionId: nullable(int()),
                periodStart: nullable(date()),
                periodEnd: nullable(date()),
              },
              [
                "id",
                "itemType",
                "name",
                "planCode",
                "intervalMonths",
                "quantity",
                "unitPrice",
                "discountAmount",
                "lineTotal",
                "subscriptionId",
                "periodStart",
                "periodEnd",
              ],
            ),
          ),
          claim: nullable(
            obj(
              {
                subscriptionId: int(),
                periodStart: nullable(date()),
                periodEnd: nullable(date()),
              },
              ["subscriptionId", "periodStart", "periodEnd"],
            ),
          ),
          payments: arr(
            obj(
              {
                id: int(),
                paymentNo: str(),
                attemptNo: int(),
                method: str(),
                status: enumOf(["PENDING", "CONFIRMED", "FAILED", "EXPIRED"]),
                amount: int(),
                provider: str(),
                providerRef: nullable(str()),
                failureCode: nullable(str()),
                createdAt: date(),
                paidAt: nullable(date()),
              },
              [
                "id",
                "paymentNo",
                "attemptNo",
                "method",
                "status",
                "amount",
                "provider",
                "providerRef",
                "failureCode",
                "createdAt",
                "paidAt",
              ],
            ),
          ),
          invoices: arr(
            obj(
              {
                id: int(),
                invoiceNo: str(),
                status: enumOf(["ISSUED", "PAID", "VOID"]),
                total: int(),
                issuedAt: date(),
                paidAt: nullable(date()),
                supersedesInvoiceId: nullable(int()),
              },
              [
                "id",
                "invoiceNo",
                "status",
                "total",
                "issuedAt",
                "paidAt",
                "supersedesInvoiceId",
              ],
            ),
          ),
          events: arr(
            obj(
              {
                id: int(),
                type: str(),
                from: nullable(str()),
                to: nullable(str()),
                actor: nullable(
                  obj({ id: int(), email: str() }, ["id", "email"]),
                ),
                createdAt: date(),
              },
              ["id", "type", "from", "to", "actor", "createdAt"],
            ),
          ),
        },
        [
          "subtotal",
          "discountAmount",
          "voucherAmount",
          "taxAmount",
          "voucher",
          "items",
          "claim",
          "payments",
          "invoices",
          "events",
        ],
      ),
    ],
  },
  MyOrder: obj(
    {
      publicId: str({
        format: "uuid",
        description: "Dipakai di /checkout/:publicId",
      }),
      orderNo: str(),
      orderType: enumOf(["SUBSCRIPTION", "PRODUCT", "TICKET"]),
      billingReason: nullable(
        enumOf(["INITIAL", "RENEWAL", "UPGRADE_PRORATA"]),
      ),
      status: enumOf(["PENDING", "PAID", "EXPIRED", "CANCELED"]),
      item: nullable(
        obj(
          {
            type: enumOf(["SUBSCRIPTION", "PRODUCT", "TICKET"]),
            name: str(),
            quantity: int(),
            intervalMonths: nullable(int()),
          },
          ["type", "name", "quantity", "intervalMonths"],
        ),
      ),
      total: int(),
      currency: str({ example: "IDR" }),
      createdAt: date(),
      dueAt: date(),
      paidAt: nullable(date()),
      invoice: nullable(
        obj({ invoiceNo: str(), status: enumOf(["ISSUED", "PAID", "VOID"]) }, [
          "invoiceNo",
          "status",
        ]),
      ),
      merchant: nullable(obj({ slug: str(), name: str() }, ["slug", "name"])),
      managed: bool({
        description:
          "Pesanan buatan admin untuk calon pemilik: dibayar lewat halaman bayar /pay/:publicId, bukan checkout",
      }),
      canPay: bool({ description: "PENDING dan belum lewat batas bayar" }),
      canClaim: bool({
        description:
          "INITIAL dibayar yang belum dipakai membuat merchant: untuk pembeli, atau untuk akun ber-email sama dengan calon pemilik pada pesanan buatan admin",
      }),
    },
    [
      "publicId",
      "orderNo",
      "orderType",
      "billingReason",
      "status",
      "item",
      "total",
      "currency",
      "createdAt",
      "dueAt",
      "paidAt",
      "invoice",
      "merchant",
      "managed",
      "canPay",
      "canClaim",
    ],
  ),
  MyOrderPage: page("MyOrder"),
  MyOrderDetail: {
    description:
      "MyOrder ditambah rincian harga, pembayaran per percobaan (tanpa referensi penyedia), Invoice yang tidak dibatalkan, dan linimasa tanpa pelaku.",
    allOf: [
      { $ref: "#/components/schemas/MyOrder" },
      obj(
        {
          subtotal: int(),
          discountAmount: int(),
          voucherAmount: int(),
          taxAmount: int(),
          voucher: nullable(
            obj(
              {
                code: str(),
                status: nullable(enumOf(["RESERVED", "CONSUMED", "RELEASED"])),
                amount: int(),
              },
              ["code", "status", "amount"],
            ),
          ),
          buyer: obj(
            {
              name: nullable(str()),
              email: nullable(str()),
              phone: nullable(str()),
            },
            ["name", "email", "phone"],
          ),
          items: arr(
            obj(
              {
                id: int(),
                itemType: enumOf(["SUBSCRIPTION", "PRODUCT", "TICKET"]),
                name: str(),
                planCode: nullable(str()),
                quantity: int(),
                intervalMonths: int(),
                unitPrice: int(),
                discountAmount: int(),
                lineTotal: int(),
                periodStart: nullable(date()),
                periodEnd: nullable(date()),
              },
              [
                "id",
                "itemType",
                "name",
                "planCode",
                "quantity",
                "intervalMonths",
                "unitPrice",
                "discountAmount",
                "lineTotal",
                "periodStart",
                "periodEnd",
              ],
            ),
          ),
          payments: arr(
            obj(
              {
                id: int(),
                attemptNo: int(),
                method: enumOf([
                  "MANUAL_TRANSFER",
                  "GATEWAY_CHECKOUT",
                  "CARD_AUTO_DEBIT",
                ]),
                status: enumOf(["PENDING", "CONFIRMED", "FAILED", "EXPIRED"]),
                amount: int(),
                createdAt: date(),
                paidAt: nullable(date()),
              },
              [
                "id",
                "attemptNo",
                "method",
                "status",
                "amount",
                "createdAt",
                "paidAt",
              ],
            ),
          ),
          invoices: arr(
            obj(
              {
                id: int(),
                invoiceNo: str(),
                status: enumOf(["ISSUED", "PAID", "VOID"]),
                total: int(),
                issuedAt: date(),
                paidAt: nullable(date()),
              },
              ["id", "invoiceNo", "status", "total", "issuedAt", "paidAt"],
            ),
          ),
          events: arr(
            obj({ id: int(), type: str(), createdAt: date() }, [
              "id",
              "type",
              "createdAt",
            ]),
          ),
        },
        [
          "subtotal",
          "discountAmount",
          "voucherAmount",
          "taxAmount",
          "voucher",
          "buyer",
          "items",
          "payments",
          "invoices",
          "events",
        ],
      ),
    ],
  },
  ClaimableOrder: obj(
    {
      publicId: str({ format: "uuid" }),
      orderNo: str(),
      plan: obj({ code: str(), name: str() }, ["code", "name"]),
      status: enumOf(["PAID"]),
      intervalMonths: int(),
      subtotal: int(),
      discountAmount: int(),
      voucherAmount: int(),
      total: int(),
      currency: str(),
      paidAt: nullable(date()),
      periodIfClaimedNow: obj({ start: date(), end: nullable(date()) }, [
        "start",
        "end",
      ]),
      benefits: {
        type: "array",
        items: obj({ key: str(), name: str(), value: nullable(int()) }, [
          "key",
          "name",
          "value",
        ]),
      },
    },
    ["publicId", "plan", "intervalMonths", "total", "benefits"],
  ),
  CheckoutOrder: obj(
    {
      publicId: str({ format: "uuid" }),
      orderNo: str({ description: "ORD-TAHUN-urut 6 digit" }),
      status: enumOf(["PENDING", "PAID", "EXPIRED", "CANCELED"]),
      billingReason: nullable(
        enumOf(["INITIAL", "RENEWAL", "UPGRADE_PRORATA"]),
      ),
      invoice: nullable(
        obj(
          {
            invoiceNo: str(),
            status: enumOf(["ISSUED", "PAID", "VOID"]),
          },
          ["invoiceNo", "status"],
        ),
      ),
      plan: nullable(obj({ code: str(), name: str() }, ["code", "name"])),
      intervalMonths: int(),
      subtotal: int(),
      discountAmount: int(),
      voucherAmount: int(),
      voucherCode: nullable(str()),
      total: int(),
      dueAt: date({ description: "Batas bayar (1 jam sejak dibuat)" }),
      paidAt: nullable(date()),
      paymentUrl: nullable(str({ description: "Tautan bayar penyedia" })),
      buyer: obj({
        name: nullable(str()),
        email: nullable(str()),
        phone: nullable(str()),
      }),
      claimed: bool({ description: "Sudah dipakai membuat merchant" }),
    },
    [
      "publicId",
      "orderNo",
      "status",
      "intervalMonths",
      "subtotal",
      "discountAmount",
      "voucherAmount",
      "total",
      "dueAt",
      "claimed",
    ],
  ),
};
