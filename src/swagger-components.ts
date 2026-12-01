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
const CONTINENTS = [
  "ASIA",
  "EUROPE",
  "NORTH_AMERICA",
  "SOUTH_AMERICA",
  "AFRICA",
  "OCEANIA",
];
const ARTICLE_TYPES = ["ARTICLE", "CAMPUS"];
const ARTICLE_STATUSES = [
  "DRAFT",
  "NEED_REVIEW",
  "SCHEDULED",
  "PUBLISHED",
  "ARCHIVED",
];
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
      target: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"], {
        description: "Jenis produk sasaran; tidak bisa diubah setelah dibuat",
      }),
      name: nullable(str()),
      type: enumOf(["PERCENT", "FIXED"]),
      value: int({ description: "PERCENT: 1-100; FIXED: Rupiah per unit" }),
      maxAmount: nullable(int({ description: "Batas potongan per unit" })),
      startsAt: nullable(date()),
      endsAt: nullable(date()),
      isActive: bool(),
      variantCount: int({
        description: "Jumlah varian produk yang memakai diskon ini",
      }),
      targets: {
        ...arr(
          obj(
            {
              id: int(),
              title: str(),
              slug: str(),
              type: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"]),
              status: enumOf(["DRAFT", "PUBLISHED", "ARCHIVED"]),
              variants: arr(
                obj(
                  {
                    id: int(),
                    name: str(),
                    price: int(),
                    isActive: bool(),
                  },
                  ["id", "name", "price", "isActive"],
                ),
              ),
            },
            ["id", "title", "slug", "type", "status", "variants"],
          ),
        ),
        description:
          "Hanya di GET /discounts/:id: produk dan varian yang memakai diskon ini",
      },
      state: ref("PromotionState"),
      translations: arr(obj({ locale: str(), name: str() })),
      createdById: nullable(int()),
      createdAt: date(),
      updatedAt: date(),
      deletedAt: nullable(date()),
    },
    ["id", "target", "type", "value", "state", "variantCount"],
  ),
  DiscountPage: page("Discount"),
  DiscountTargetsBody: obj({
    attach: {
      ...arr(int({ minimum: 1 })),
      description:
        "Id varian produk (ProductVariant.id) yang dipasangi diskon; jenis produk harus sama dengan target. Diskon lain di varian itu diganti.",
    },
    detach: {
      ...arr(int({ minimum: 1 })),
      description: "Id varian yang dilepas dari diskon ini",
    },
    replace: bool({
      description:
        "true: varian lain yang memakai diskon ini dan tidak ada di attach ikut dilepas",
    }),
  }),
  DiscountCreateBody: obj(
    {
      target: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"], {
        default: "TICKET",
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
      target: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"], {
        description:
          "Jenis produk; voucher hanya berlaku untuk pesanan jenis ini",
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
        description:
          "false: tidak berlaku bila salah satu item pesanan memakai Discount",
      }),
      products: {
        ...arr(
          obj(
            {
              id: int(),
              title: str(),
              slug: str(),
              type: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"]),
              status: enumOf(["DRAFT", "PUBLISHED", "ARCHIVED"]),
            },
            ["id", "title", "slug", "type", "status"],
          ),
        ),
        description:
          "Batasan produk; kosong = berlaku untuk semua produk sejenis target",
      },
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
      "target",
      "type",
      "value",
      "usedCount",
      "perUserLimit",
      "stackWithDiscount",
      "products",
      "isActive",
      "state",
      "createdAt",
    ],
  ),
  VoucherPage: page("Voucher"),
  PromotionOverview: (() => {
    const states = obj(
      { INACTIVE: int(), SCHEDULED: int(), RUNNING: int(), ENDED: int() },
      ["INACTIVE", "SCHEDULED", "RUNNING", "ENDED"],
    );
    const TYPES = ["TICKET", "DIGITAL_PRODUCT", "MERCH"];
    const targets = obj(
      Object.fromEntries(TYPES.map((t) => [t, int()])),
      TYPES,
    );
    const money = obj({ count: int(), amount: int() }, ["count", "amount"]);
    const target = enumOf(TYPES);
    return obj(
      {
        discounts: obj(
          {
            total: int(),
            byState: states,
            byTarget: targets,
            variantsDiscounted: int({
              description: "Varian yang memasang diskon (apa pun statusnya)",
            }),
            variantsRunning: int({
              description: "Varian dengan diskon yang sedang berjalan",
            }),
          },
          [
            "total",
            "byState",
            "byTarget",
            "variantsDiscounted",
            "variantsRunning",
          ],
        ),
        vouchers: obj(
          {
            total: int(),
            byState: states,
            byTarget: targets,
            scoped: int({ description: "Voucher dengan batasan produk" }),
            unscoped: int(),
          },
          ["total", "byState", "byTarget", "scoped", "unscoped"],
        ),
        redemptions: obj(
          { reserved: money, consumed: money, released: money },
          ["reserved", "consumed", "released"],
        ),
        impact: obj(
          {
            discountAmount: int({
              description: "Total potongan Discount di Order PAID",
            }),
            voucherAmount: int({
              description: "Total potongan voucher di Order PAID",
            }),
            byType: obj(
              Object.fromEntries(
                TYPES.map((t) => [
                  t,
                  obj(
                    {
                      paidOrders: int(),
                      discountAmount: int(),
                      voucherAmount: int(),
                    },
                    ["paidOrders", "discountAmount", "voucherAmount"],
                  ),
                ]),
              ),
              TYPES,
            ),
          },
          ["discountAmount", "voucherAmount", "byType"],
        ),
        endingSoon: obj(
          {
            days: int(),
            discounts: arr(
              obj(
                {
                  id: int(),
                  name: nullable(str()),
                  target,
                  type: enumOf(["PERCENT", "FIXED"]),
                  value: int(),
                  endsAt: date(),
                  variantCount: int(),
                },
                [
                  "id",
                  "name",
                  "target",
                  "type",
                  "value",
                  "endsAt",
                  "variantCount",
                ],
              ),
            ),
            vouchers: arr(
              obj(
                {
                  id: int(),
                  code: str(),
                  name: nullable(str()),
                  target,
                  endsAt: date(),
                  usedCount: int(),
                  usageLimit: nullable(int()),
                },
                [
                  "id",
                  "code",
                  "name",
                  "target",
                  "endsAt",
                  "usedCount",
                  "usageLimit",
                ],
              ),
            ),
          },
          ["days", "discounts", "vouchers"],
        ),
        nearlyExhausted: arr(
          obj(
            {
              id: int(),
              code: str(),
              name: nullable(str()),
              target,
              usedCount: int(),
              usageLimit: int(),
              state: ref("PromotionState"),
            },
            [
              "id",
              "code",
              "name",
              "target",
              "usedCount",
              "usageLimit",
              "state",
            ],
          ),
        ),
        topVouchers: arr(
          obj(
            {
              id: int(),
              code: str(),
              name: nullable(str()),
              target,
              consumed: int(),
              discountAmount: int(),
            },
            ["id", "code", "name", "target", "consumed", "discountAmount"],
          ),
        ),
      },
      [
        "discounts",
        "vouchers",
        "redemptions",
        "impact",
        "endingSoon",
        "nearlyExhausted",
        "topVouchers",
      ],
    );
  })(),
  Category: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      slug: str(),
      name: str(),
      description: nullable(str()),
      productType: nullable(
        enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"], {
          description: "null = berlaku untuk semua jenis produk",
        }),
      ),
      parentId: nullable(int()),
      order: int(),
      isActive: bool(),
      productCount: int({
        description: "Produk (belum dihapus) yang memakai kategori ini",
      }),
      createdAt: date(),
      updatedAt: date(),
    },
    [
      "id",
      "publicId",
      "slug",
      "name",
      "description",
      "productType",
      "parentId",
      "order",
      "isActive",
      "productCount",
      "createdAt",
      "updatedAt",
    ],
  ),
  CategoryTreeItem: {
    allOf: [
      { $ref: "#/components/schemas/Category" },
      obj({ children: arr(ref("Category")) }, ["children"]),
    ],
  },
  CategoryTreePage: page("CategoryTreeItem"),
  CategoryBody: obj({
    name: str({ maxLength: 120 }),
    slug: str({ maxLength: 120, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
    description: nullable(str({ maxLength: 500 })),
    productType: nullable(enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"])),
    parentId: nullable(int({ minimum: 1 })),
    order: int({ minimum: 0, maximum: 9999 }),
    isActive: bool(),
  }),
  CampusAdmin: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      slug: str(),
      name: str(),
      shortName: nullable(str()),
      logoUrl: str({ description: "URL absolut atau path aset web" }),
      logoWide: bool({ description: "Logo horizontal/wordmark" }),
      countryCode: str({ description: "ISO 3166-1 alpha-2" }),
      continent: enumOf(CONTINENTS),
      city: nullable(str()),
      websiteUrl: nullable(str()),
      description: nullable(str()),
      order: int(),
      isActive: bool(),
      articleId: nullable(
        int({ description: "Artikel dedicated; null = belum ada" }),
      ),
      createdAt: date(),
      updatedAt: date(),
    },
    [
      "id",
      "publicId",
      "slug",
      "name",
      "shortName",
      "logoUrl",
      "logoWide",
      "countryCode",
      "continent",
      "city",
      "websiteUrl",
      "description",
      "order",
      "isActive",
      "articleId",
      "createdAt",
      "updatedAt",
    ],
  ),
  CampusAdminPage: page("CampusAdmin"),
  CampusPublic: obj(
    {
      publicId: str({ format: "uuid" }),
      slug: str(),
      name: str(),
      shortName: nullable(str()),
      logoUrl: str(),
      logoWide: bool(),
      countryCode: str(),
      continent: enumOf(CONTINENTS),
      city: nullable(str()),
      websiteUrl: nullable(str()),
      description: nullable(str()),
      article: nullable({
        ...ref("ArticleRead"),
        description:
          "Artikel type CAMPUS; null bila belum ada atau belum terbit",
      }),
      relatedArticles: arr(ref("ArticleCard")),
    },
    [
      "publicId",
      "slug",
      "name",
      "shortName",
      "logoUrl",
      "logoWide",
      "countryCode",
      "continent",
      "city",
      "websiteUrl",
      "description",
      "article",
      "relatedArticles",
    ],
  ),
  CampusShowcase: obj(
    {
      data: arr(
        obj(
          {
            continent: enumOf(CONTINENTS),
            campuses: arr(
              obj(
                {
                  slug: str(),
                  name: str(),
                  shortName: nullable(str()),
                  logoUrl: str(),
                  logoWide: bool(),
                  countryCode: str(),
                },
                [
                  "slug",
                  "name",
                  "shortName",
                  "logoUrl",
                  "logoWide",
                  "countryCode",
                ],
              ),
            ),
          },
          ["continent", "campuses"],
        ),
      ),
    },
    ["data"],
  ),
  CampusBody: obj({
    name: str({ maxLength: 255 }),
    slug: str({ maxLength: 150, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
    shortName: nullable(str({ maxLength: 80 })),
    logoUrl: str({ maxLength: 500 }),
    logoWide: bool(),
    countryCode: str({ pattern: "^[A-Za-z]{2}$" }),
    continent: enumOf(CONTINENTS),
    city: nullable(str({ maxLength: 120 })),
    websiteUrl: nullable(str({ maxLength: 500, format: "uri" })),
    description: nullable(str({ maxLength: 500 })),
    order: int({ minimum: 0, maximum: 9999 }),
    isActive: bool(),
    articleId: nullable(int({ minimum: 1 })),
  }),
  CampusRef: obj(
    {
      id: int(),
      slug: str(),
      name: str(),
      shortName: nullable(str()),
      logoUrl: str(),
      logoWide: bool(),
    },
    ["id", "slug", "name", "shortName", "logoUrl", "logoWide"],
  ),
  ArticleAuthor: obj(
    {
      id: int(),
      displayName: nullable(str()),
      fullName: nullable(str()),
      avatarUrl: nullable(str()),
    },
    ["id", "displayName", "fullName", "avatarUrl"],
  ),
  ArticleCard: obj(
    {
      slug: str(),
      title: str(),
      excerpt: nullable(str()),
      primaryImageUrl: nullable(str()),
      primaryImageAlt: nullable(str()),
      readTimeMin: nullable(int()),
      publishedAt: nullable(date()),
      author: nullable(
        obj({ displayName: nullable(str()), fullName: nullable(str()) }, [
          "displayName",
          "fullName",
        ]),
      ),
    },
    [
      "slug",
      "title",
      "excerpt",
      "primaryImageUrl",
      "primaryImageAlt",
      "readTimeMin",
      "publishedAt",
      "author",
    ],
  ),
  ArticleCardPage: page("ArticleCard"),
  ArticleRead: {
    allOf: [
      { $ref: "#/components/schemas/ArticleCard" },
      obj(
        {
          subtitle: nullable(str()),
          body: nullable(str({ description: "HTML hasil render API" })),
          metaTitle: nullable(str()),
          metaDescription: nullable(str()),
          updatedAt: date(),
          campuses: arr(ref("CampusRef")),
        },
        ["subtitle", "body", "metaTitle", "metaDescription", "updatedAt"],
      ),
    ],
  },
  ArticleAdminListItem: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      type: enumOf(ARTICLE_TYPES),
      status: enumOf(ARTICLE_STATUSES),
      locale: str(),
      slug: str(),
      title: str(),
      excerpt: nullable(str()),
      primaryImageUrl: nullable(str()),
      isFeatured: bool(),
      publishedAt: nullable(date()),
      publishScheduledAt: nullable(date()),
      createdAt: date(),
      updatedAt: date(),
      author: nullable(ref("ArticleAuthor")),
      campus: nullable({
        ...ref("CampusRef"),
        description: "Type CAMPUS: kampus yang memakai artikel ini",
      }),
      campusCount: int({ description: "Type ARTICLE: jumlah kampus terkait" }),
    },
    [
      "id",
      "publicId",
      "type",
      "status",
      "locale",
      "slug",
      "title",
      "excerpt",
      "primaryImageUrl",
      "isFeatured",
      "publishedAt",
      "publishScheduledAt",
      "createdAt",
      "updatedAt",
      "author",
      "campus",
      "campusCount",
    ],
  ),
  ArticleAdminPage: page("ArticleAdminListItem"),
  ArticleAdmin: obj(
    {
      id: int(),
      publicId: str({ format: "uuid" }),
      type: enumOf(ARTICLE_TYPES),
      status: enumOf(ARTICLE_STATUSES),
      locale: str(),
      slug: str(),
      title: str(),
      subtitle: nullable(str()),
      excerpt: nullable(str()),
      bodyJson: nullable({
        type: "object",
        additionalProperties: true,
        description: "Dokumen Tiptap",
      }),
      readTimeMin: nullable(int()),
      primaryImageUrl: nullable(str()),
      primaryImageAlt: nullable(str()),
      metaTitle: nullable(str()),
      metaDescription: nullable(str()),
      isFeatured: bool(),
      publishedAt: nullable(date()),
      publishScheduledAt: nullable(date()),
      createdAt: date(),
      updatedAt: date(),
      author: nullable(ref("ArticleAuthor")),
      campus: nullable(ref("CampusRef")),
      campuses: arr(ref("CampusRef")),
    },
    [
      "id",
      "publicId",
      "type",
      "status",
      "locale",
      "slug",
      "title",
      "subtitle",
      "excerpt",
      "bodyJson",
      "readTimeMin",
      "primaryImageUrl",
      "primaryImageAlt",
      "metaTitle",
      "metaDescription",
      "isFeatured",
      "publishedAt",
      "publishScheduledAt",
      "createdAt",
      "updatedAt",
      "author",
      "campus",
      "campuses",
    ],
  ),
  ArticleUpdateBody: obj({
    title: str({ maxLength: 500 }),
    slug: str({ maxLength: 255, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
    subtitle: nullable(str({ maxLength: 500 })),
    excerpt: nullable(str({ maxLength: 1000 })),
    bodyJson: nullable({ type: "object", additionalProperties: true }),
    status: enumOf(ARTICLE_STATUSES),
    publishScheduledAt: nullable(date()),
    locale: enumOf(["id", "en"]),
    primaryImageUrl: nullable(str({ maxLength: 500 })),
    primaryImageAlt: nullable(str({ maxLength: 255 })),
    metaTitle: nullable(str({ maxLength: 60 })),
    metaDescription: nullable(str({ maxLength: 160 })),
    isFeatured: bool(),
    campusId: nullable(int({ minimum: 1, description: "Hanya type CAMPUS" })),
    campusIds: arr(int({ minimum: 1 })),
  }),
  ArticleCreateBody: {
    allOf: [
      { $ref: "#/components/schemas/ArticleUpdateBody" },
      obj({ type: enumOf(ARTICLE_TYPES) }, ["type", "title", "slug"]),
    ],
  },
  ProductOption: obj(
    {
      id: int(),
      slug: str(),
      title: str(),
      type: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"]),
      status: enumOf(["DRAFT", "PUBLISHED", "ARCHIVED"]),
      variants: arr(
        obj(
          {
            id: int(),
            name: str(),
            price: int(),
            isActive: bool(),
            discount: nullable(
              obj({ id: int(), name: nullable(str()) }, ["id", "name"]),
            ),
          },
          ["id", "name", "price", "isActive", "discount"],
        ),
      ),
    },
    ["id", "slug", "title", "type", "status", "variants"],
  ),
  ProductOptionPage: page("ProductOption"),
  VoucherPreviewBody: obj(
    {
      voucherCode: str({ pattern: "^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$" }),
      items: {
        ...arr(
          obj(
            {
              variantId: int({ minimum: 1 }),
              quantity: int({ minimum: 1, maximum: 20 }),
            },
            ["variantId", "quantity"],
          ),
        ),
        minItems: 1,
        maxItems: 20,
      },
    },
    ["voucherCode", "items"],
  ),
  VoucherPreview: obj(
    {
      voucher: obj({ code: str(), name: nullable(str()) }, ["code", "name"]),
      subtotal: int(),
      discountAmount: int(),
      voucherAmount: int(),
      total: int({ description: "Belum termasuk ongkir" }),
    },
    ["voucher", "subtotal", "discountAmount", "voucherAmount", "total"],
  ),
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
          paidAt: nullable(date()),
          itemType: nullable(enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"])),
          itemName: nullable(str()),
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
      target: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"], {
        default: "TICKET",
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
      productIds: {
        ...arr(int({ minimum: 1 })),
        description:
          "Batasan produk (jenis sama dengan target); kosong = semua produk sejenis",
      },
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
      productIds: {
        ...arr(int({ minimum: 1 })),
        description:
          "Dikirim = mengganti seluruh batasan produk; [] = tanpa batasan",
      },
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
      orderType: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"]),
      status: enumOf(["PENDING", "PAID", "EXPIRED", "CANCELED"]),
      beneficiaryEmail: nullable(
        str({
          description:
            "Penerima untuk Order buatan admin; kosong untuk Order checkout biasa",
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
            type: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"]),
            name: str({ description: "Nama produk — varian (snapshot)" }),
            variantName: nullable(str()),
            quantity: int(),
          },
          ["type", "name", "variantName", "quantity"],
        ),
      ),
      ticket: nullable(
        obj(
          {
            ticketCode: nullable(str({ description: "Kode tiket pertama" })),
            startAt: nullable(date()),
            timezone: str(),
          },
          ["ticketCode", "startAt", "timezone"],
        ),
      ),
      shipping: nullable(
        obj(
          {
            recipientName: nullable(str()),
            city: nullable(str()),
            province: nullable(str()),
          },
          ["recipientName", "city", "province"],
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
      createdAt: date(),
      dueAt: date(),
      paidAt: nullable(date()),
    },
    [
      "id",
      "publicId",
      "orderNo",
      "orderType",
      "status",
      "beneficiaryEmail",
      "source",
      "buyer",
      "item",
      "ticket",
      "shipping",
      "total",
      "currency",
      "lastPayment",
      "invoice",
      "createdAt",
      "dueAt",
      "paidAt",
    ],
  ),
  OrderStats: obj(
    {
      total: int(),
      byStatus: obj(
        { PENDING: int(), PAID: int(), EXPIRED: int(), CANCELED: int() },
        ["PENDING", "PAID", "EXPIRED", "CANCELED"],
      ),
      byType: obj(
        Object.fromEntries(
          ["TICKET", "DIGITAL_PRODUCT", "MERCH"].map((type) => [
            type,
            obj({ total: int(), paid: int(), revenue: int() }, [
              "total",
              "paid",
              "revenue",
            ]),
          ]),
        ),
        ["TICKET", "DIGITAL_PRODUCT", "MERCH"],
      ),
      revenue: int({ description: "Jumlah total Order PAID (Rupiah)" }),
    },
    ["total", "byStatus", "byType", "revenue"],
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
      "OrderListItem ditambah rincian: subtotal, diskon, voucher, ongkir, pajak, baris item, alamat kirim (MERCH), tiket (TICKET), riwayat Payment, daftar Invoice, dan linimasa OrderEvent.",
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
          shippingAmount: int(),
          shippingAddress: nullable(
            obj(
              {
                label: nullable(str()),
                recipientName: nullable(str()),
                phone: nullable(str()),
                addressLine: nullable(str()),
                subdistrict: nullable(str()),
                district: nullable(str()),
                city: nullable(str()),
                province: nullable(str()),
                postalCode: nullable(str()),
              },
              [
                "label",
                "recipientName",
                "phone",
                "addressLine",
                "subdistrict",
                "district",
                "city",
                "province",
                "postalCode",
              ],
            ),
          ),
          ticket: nullable(
            obj(
              {
                productId: nullable(int()),
                productSlug: nullable(str()),
                productTitle: nullable(str()),
                startAt: nullable(date()),
                endAt: nullable(date()),
                timezone: str(),
                format: nullable(enumOf(["ONLINE", "OFFLINE", "HYBRID"])),
                entitlements: arr(
                  obj(
                    {
                      publicId: str({ format: "uuid" }),
                      ticketCode: nullable(str()),
                      status: enumOf(["ACTIVE", "USED", "REVOKED"]),
                      checkedInAt: nullable(date()),
                      variantName: nullable(str()),
                    },
                    [
                      "publicId",
                      "ticketCode",
                      "status",
                      "checkedInAt",
                      "variantName",
                    ],
                  ),
                ),
              },
              [
                "productId",
                "productSlug",
                "productTitle",
                "startAt",
                "endAt",
                "timezone",
                "format",
                "entitlements",
              ],
            ),
          ),
          items: arr(
            obj(
              {
                id: int(),
                itemType: enumOf(["TICKET", "DIGITAL_PRODUCT", "MERCH"]),
                name: str(),
                quantity: int(),
                unitPrice: int(),
                discountAmount: int(),
                lineTotal: int(),
              },
              [
                "id",
                "itemType",
                "name",
                "quantity",
                "unitPrice",
                "discountAmount",
                "lineTotal",
              ],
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
          "shippingAmount",
          "shippingAddress",
          "ticket",
          "items",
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
