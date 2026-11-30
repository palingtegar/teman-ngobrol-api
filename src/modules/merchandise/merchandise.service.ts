import { injectable } from "tsyringe";
import {
  ItemType,
  OrderType,
  Prisma,
  ProductStatus,
  ProductType,
} from "../../generated/prisma/client";
import { t } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { CHECKOUT_TTL_MS } from "../billing/billing-constants";
import { CheckoutService } from "../billing/checkout.service";
import { nextNumber } from "../billing/number-sequence";
import { lockOrder, recordOrderEvent } from "../billing/order-events";
import { OrderLifecycleService } from "../billing/order-lifecycle.service";
import { applyVoucherToOrder } from "../billing/voucher-engine";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  assertVariantDiscounts,
  syncProductVariants,
} from "../product/product-variant-sync";
import { discountAmount } from "../promotion/promotion-rules";
import { promotionState } from "../promotion/promotion-state";
import { CheckoutMerchandiseDTO } from "./dto/checkout-merchandise.dto";
import { CreateMerchandiseDTO } from "./dto/create-merchandise.dto";
import {
  GetAdminMerchandiseDTO,
  GetMerchandiseDTO,
} from "./dto/get-merchandise.dto";
import { UpdateMerchandiseDTO } from "./dto/update-merchandise.dto";

const merchInclude = {
  categories: {
    where: { category: { deletedAt: null, isActive: true } },
    orderBy: [
      { isPrimary: "desc" as const },
      { category: { order: "asc" as const } },
    ],
    include: {
      category: {
        include: {
          parent: { select: { id: true, slug: true, name: true } },
        },
      },
    },
  },
  variants: {
    where: { deletedAt: null },
    orderBy: [{ order: "asc" as const }, { id: "asc" as const }],
    include: {
      discount: {
        include: { translations: true },
      },
    },
  },
} satisfies Prisma.ProductInclude;

type MerchRow = Prisma.ProductGetPayload<{ include: typeof merchInclude }>;
type MerchOrder = Prisma.ProductOrderByWithRelationInput;

const MERCH_SORT_COLUMNS: Record<string, (d: "asc" | "desc") => MerchOrder> = {
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
  title: (d) => ({ title: d }),
};

const computeVariantPricing = (
  variant: MerchRow["variants"][number],
  now: Date,
) => {
  const activeDiscount =
    variant.discount &&
    !variant.discount.deletedAt &&
    promotionState(variant.discount, now) === "RUNNING"
      ? variant.discount
      : null;
  const off = activeDiscount
    ? discountAmount(variant.price, activeDiscount)
    : 0;
  const effectivePrice = Math.max(0, variant.price - off);

  return {
    id: variant.id,
    publicId: variant.publicId,
    sku: variant.sku,
    name: variant.name,
    price: variant.price,
    discountAmount: off,
    effectivePrice,
    // Diskon terpasang (apa pun statusnya); `discount` hanya diisi bila sedang berjalan.
    discountId: variant.discountId,
    discount: activeDiscount
      ? {
          id: activeDiscount.id,
          type: activeDiscount.type,
          value: activeDiscount.value,
          name:
            activeDiscount.translations.find((tr) => tr.locale === "id")
              ?.name ??
            activeDiscount.translations[0]?.name ??
            null,
        }
      : null,
    stock: variant.stock,
    soldCount: variant.soldCount,
    remainingStock:
      variant.stock === null
        ? null
        : Math.max(0, variant.stock - variant.soldCount),
    weightGram: variant.weightGram,
    isDefault: variant.isDefault,
    isActive: variant.isActive,
    order: variant.order,
  };
};

export const toMerchandiseView = (
  row: MerchRow,
  now: Date = new Date(),
  /** Admin: kirim juga varian non-aktif (untuk form edit). */
  includeInactiveVariants = false,
) => {
  const activeVariants = row.variants
    .filter((v) => v.isActive)
    .map((v) => computeVariantPricing(v, now));
  const variants = includeInactiveVariants
    ? row.variants.map((v) => computeVariantPricing(v, now))
    : activeVariants;

  const minEffectivePrice =
    activeVariants.length > 0
      ? Math.min(...activeVariants.map((v) => v.effectivePrice))
      : 0;
  const minNormalPrice =
    activeVariants.length > 0
      ? Math.min(...activeVariants.map((v) => v.price))
      : 0;

  const hasUnlimited = activeVariants.some((v) => v.stock === null);
  const stockTotal = hasUnlimited
    ? null
    : activeVariants.reduce((sum, v) => sum + (v.stock ?? 0), 0);
  const stockSold = activeVariants.reduce((sum, v) => sum + v.soldCount, 0);
  const stockLeft =
    stockTotal === null ? null : Math.max(0, stockTotal - stockSold);

  const isLimitedCampus = row.categories.some(
    (pc) =>
      pc.category.slug === "limited-campus" ||
      pc.category.parent?.slug === "limited-campus",
  );

  return {
    id: row.id,
    publicId: row.publicId,
    slug: row.slug,
    status: row.status,
    categories: row.categories.map((pc) => ({
      id: pc.category.id,
      publicId: pc.category.publicId,
      slug: pc.category.slug,
      name: pc.category.name,
      parentId: pc.category.parentId,
      parent: pc.category.parent,
      isPrimary: pc.isPrimary,
    })),
    isFeatured: row.isFeatured,
    isLimitedCampus,
    title: row.title,
    summary: row.summary,
    description: row.description,
    thumbnailUrl: row.thumbnailUrl,
    publishedAt: row.publishedAt,
    minPrice: minNormalPrice,
    effectivePrice: minEffectivePrice,
    stockTotal,
    stockSold,
    stockLeft,
    variants,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

@injectable()
export class MerchandiseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
    private readonly orderLifecycleService: OrderLifecycleService,
    private readonly checkoutService: CheckoutService,
  ) {}

  // ── Publik ───────────────────────────────────────────────────────────────

  getMerchandise = async (dto: GetMerchandiseDTO) => {
    const { page, take, sortBy, sortOrder, category } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const where: Prisma.ProductWhereInput = {
      type: ProductType.MERCH,
      status: ProductStatus.PUBLISHED,
      deletedAt: null,
      ...(category && {
        categories: {
          some: {
            category: {
              deletedAt: null,
              isActive: true,
              OR: [{ slug: category }, { parent: { slug: category } }],
            },
          },
        },
      }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { summary: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      MERCH_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [items, count] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: merchInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: items.map((row) => toMerchandiseView(row, now)),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };

  getMerchandiseStats = async () => {
    const items = await this.prisma.product.findMany({
      where: {
        type: ProductType.MERCH,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
      },
      select: {
        id: true,
        categories: {
          select: {
            category: {
              select: { slug: true, parent: { select: { slug: true } } },
            },
          },
        },
        variants: {
          where: { deletedAt: null, isActive: true },
          select: { stock: true, soldCount: true },
        },
      },
    });

    let limitedCount = 0;
    let inStockCount = 0;

    for (const item of items) {
      const isLimited = item.categories.some(
        (pc) =>
          pc.category.slug === "limited-campus" ||
          pc.category.parent?.slug === "limited-campus",
      );
      if (isLimited) limitedCount++;

      const hasStock = item.variants.some(
        (v) => v.stock === null || v.stock > v.soldCount,
      );
      if (hasStock) inStockCount++;
    }

    return {
      totalItems: items.length,
      limitedCount,
      inStockCount,
    };
  };

  getFeaturedMerchandise = async () => {
    const now = new Date();
    const featured = await this.prisma.product.findFirst({
      where: {
        type: ProductType.MERCH,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
      },
      include: merchInclude,
      orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
    });
    return featured ? toMerchandiseView(featured, now) : null;
  };

  getMerchandiseCategories = async () => {
    const categories = await this.prisma.category.findMany({
      where: {
        parentId: null,
        isActive: true,
        deletedAt: null,
        OR: [{ productType: ProductType.MERCH }, { productType: null }],
      },
      orderBy: [{ order: "asc" }, { name: "asc" }],
      select: {
        id: true,
        publicId: true,
        slug: true,
        name: true,
        description: true,
        parentId: true,
        order: true,
        children: {
          where: { isActive: true, deletedAt: null },
          orderBy: [{ order: "asc" }, { name: "asc" }],
          select: {
            id: true,
            publicId: true,
            slug: true,
            name: true,
            description: true,
            parentId: true,
            order: true,
          },
        },
      },
    });
    return categories;
  };

  getMerchandiseItem = async (slugOrPublicId: string) => {
    const item = await this.prisma.product.findFirst({
      where: {
        type: ProductType.MERCH,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
        OR: [{ slug: slugOrPublicId }, { publicId: slugOrPublicId }],
      },
      include: merchInclude,
    });
    if (!item) throw new ApiError("merchandise.notFound", 404);
    return toMerchandiseView(item);
  };

  // ── Pengguna login (Checkout) ────────────────────────────────────────────

  checkoutMerchandise = async (userId: number, body: CheckoutMerchandiseDTO) => {
    const now = new Date();
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        fullName: true,
        displayName: true,
        phone: true,
      },
    });
    if (!user) throw new ApiError("errors.unauthorized", 401);

    // Snapshot alamat pengiriman jika dipilih
    let shippingAddressSnapshot: Prisma.InputJsonValue | undefined;
    if (body.shippingAddressId) {
      const userAddress = await this.prisma.userAddress.findFirst({
        where: {
          id: body.shippingAddressId,
          userId,
          purpose: "SHIPPING",
          deletedAt: null,
        },
        include: {
          address: {
            include: {
              subdistrict: {
                include: {
                  district: {
                    include: { city: { include: { province: true } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!userAddress) throw new ApiError("address.notFound", 404);
      const addr = userAddress.address;
      const sub = addr.subdistrict;
      const city = sub.district.city;
      shippingAddressSnapshot = {
        label: userAddress.label,
        recipientName: userAddress.recipientName,
        recipientPhone: userAddress.recipientPhone,
        street: addr.street,
        notes: addr.notes,
        postalCode: addr.postalCode,
        subdistrict: sub.name,
        district: sub.district.name,
        city: `${city.type === "KABUPATEN" ? "Kab." : "Kota"} ${city.name}`,
        province: city.province.name,
      };
    }

    // Gabungkan duplikat variantId jika ada
    const qtyByVariant = new Map<number, number>();
    for (const line of body.items) {
      qtyByVariant.set(
        line.variantId,
        (qtyByVariant.get(line.variantId) ?? 0) + line.quantity,
      );
    }
    const variantIds = [...qtyByVariant.keys()];

    const variants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: variantIds },
        isActive: true,
        deletedAt: null,
        product: {
          type: ProductType.MERCH,
          status: ProductStatus.PUBLISHED,
          deletedAt: null,
        },
      },
      include: {
        product: { select: { id: true, title: true } },
        discount: { include: { translations: true } },
      },
    });
    if (variants.length !== variantIds.length) {
      throw new ApiError("merchandise.variantNotFound", 404);
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      // Lock variant rows untuk mencegah overselling
      const lockedRows = await tx.$queryRaw<
        Array<{ id: number; stock: number | null; sold_count: number }>
      >`SELECT id, stock, sold_count FROM product_variants WHERE id IN (${Prisma.join(variantIds)}) FOR UPDATE`;

      const lockedMap = new Map(lockedRows.map((r) => [r.id, r]));

      let subtotal = 0;
      let totalDiscount = 0;

      const orderItemsData = variants.map((variant) => {
        const quantity = qtyByVariant.get(variant.id)!;
        const locked = lockedMap.get(variant.id);
        if (!locked) throw new ApiError("merchandise.variantNotFound", 404);
        if (
          locked.stock !== null &&
          locked.sold_count + quantity > locked.stock
        ) {
          throw new ApiError("merchandise.insufficientStock", 409);
        }

        const pricing = computeVariantPricing(variant, now);
        const lineSubtotal = pricing.price * quantity;
        const lineDiscount = pricing.discountAmount * quantity;
        const lineTotal = lineSubtotal - lineDiscount;

        subtotal += lineSubtotal;
        totalDiscount += lineDiscount;

        return {
          itemType: ItemType.MERCH,
          productId: variant.product.id,
          variantId: variant.id,
          itemName: `${variant.product.title} — ${variant.name}`.slice(0, 150),
          quantity,
          unitPrice: pricing.price,
          discountId: pricing.discount?.id ?? null,
          discountAmount: lineDiscount,
          lineTotal,
        };
      });

      const total = Math.max(0, subtotal - totalDiscount);

      const order = await tx.order.create({
        data: {
          orderNo: await nextNumber(tx, "ORD"),
          orderType: OrderType.MERCH,
          status: "PENDING",
          createdByUserId: userId,
          buyerName: user.fullName ?? user.displayName ?? null,
          buyerEmail: user.email,
          buyerPhone: user.phone ?? null,
          subtotal,
          discountAmount: totalDiscount,
          voucherAmount: 0,
          shippingAmount: 0,
          taxAmount: 0,
          total,
          ...(shippingAddressSnapshot && { shippingAddressSnapshot }),
          dueAt: new Date(now.getTime() + CHECKOUT_TTL_MS),
          items: { create: orderItemsData },
        },
        select: { id: true, publicId: true, total: true },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        type: "ORDER_CREATED",
        to: "PENDING",
        actorUserId: userId,
        payload: { itemCount: orderItemsData.length },
      });

      // Voucher dari kartu beli: dinilai ulang dan ditahan di transaksi yang sama.
      const finalTotal = body.voucherCode
        ? (
            await applyVoucherToOrder(tx, {
              orderId: order.id,
              userId,
              code: body.voucherCode,
              now,
            })
          ).total
        : order.total;

      if (finalTotal === 0) {
        const lockedOrder = (await lockOrder(tx, { id: order.id }))!;
        await this.orderLifecycleService.settlePaid(
          tx,
          lockedOrder,
          null,
          userId,
        );
        return {
          orderId: order.id,
          orderPublicId: order.publicId,
          paidImmediately: true,
        };
      }

      return {
        orderId: order.id,
        orderPublicId: order.publicId,
        paidImmediately: false,
      };
    });

    if (!txResult.paidImmediately) {
      await this.checkoutService.ensurePayment(txResult.orderId, userId);
    }

    const orderView = await this.checkoutService.getOrder(
      userId,
      txResult.orderPublicId,
    );

    return { order: orderView };
  };

  // ── Admin ────────────────────────────────────────────────────────────────

  getAdminMerchandise = async (dto: GetAdminMerchandiseDTO) => {
    const { page, take, sortBy, sortOrder, category, productStatus } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const where: Prisma.ProductWhereInput = {
      type: ProductType.MERCH,
      deletedAt: null,
      ...(productStatus && { status: productStatus }),
      ...(category && {
        categories: {
          some: {
            category: {
              deletedAt: null,
              isActive: true,
              OR: [{ slug: category }, { parent: { slug: category } }],
            },
          },
        },
      }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { summary: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      MERCH_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [items, count] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: merchInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: items.map((row) => toMerchandiseView(row, now)),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };

  getAdminMerchandiseStats = async () => {
    const where: Prisma.ProductWhereInput = {
      type: ProductType.MERCH,
      deletedAt: null,
    };

    const [byStatus, featured, outOfStock] = await Promise.all([
      this.prisma.product.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      }),
      this.prisma.product.count({ where: { ...where, isFeatured: true } }),
      this.prisma.productVariant.count({
        where: {
          deletedAt: null,
          isActive: true,
          stock: { not: null },
          product: where,
          soldCount: { gte: this.prisma.productVariant.fields.stock },
        },
      }),
    ]);

    const countOf = (status: ProductStatus) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;

    return {
      total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
      published: countOf(ProductStatus.PUBLISHED),
      draft: countOf(ProductStatus.DRAFT),
      archived: countOf(ProductStatus.ARCHIVED),
      featured,
      outOfStockVariants: outOfStock,
    };
  };

  getAdminMerchandiseItem = async (id: number) => {
    const item = await this.prisma.product.findFirst({
      where: { id, type: ProductType.MERCH, deletedAt: null },
      include: merchInclude,
    });
    if (!item) throw new ApiError("merchandise.notFound", 404);
    return toMerchandiseView(item, new Date(), true);
  };

  createMerchandise = async (
    actorUserId: number,
    body: CreateMerchandiseDTO,
  ) => {
    const slugTaken = await this.prisma.product.findUnique({
      where: { slug: body.slug.trim() },
      select: { id: true },
    });
    if (slugTaken) throw new ApiError("merchandise.slugTaken", 409);
    await assertVariantDiscounts(
      this.prisma,
      ProductType.MERCH,
      body.variants,
    );

    const status = body.status ?? ProductStatus.DRAFT;

    const created = await this.prisma.product.create({
      data: {
        slug: body.slug.trim(),
        type: ProductType.MERCH,
        status,
        isFeatured: body.isFeatured ?? false,
        title: body.title.trim(),
        summary: body.summary?.trim() || null,
        description: body.description ?? null,
        thumbnailUrl: body.thumbnailUrl?.trim() || null,
        createdById: actorUserId,
        publishedAt: status === ProductStatus.PUBLISHED ? new Date() : null,
        ...(body.categoryIds?.length
          ? {
              categories: {
                create: [...new Set(body.categoryIds)].map(
                  (categoryId, idx) => ({
                    categoryId,
                    isPrimary: idx === 0,
                  }),
                ),
              },
            }
          : {}),
        variants: {
          create: body.variants.map((variant, idx) => ({
            name: variant.name.trim(),
            sku: variant.sku?.trim() || null,
            price: variant.price,
            discountId: variant.discountId ?? null,
            stock: variant.stock ?? null,
            weightGram: variant.weightGram ?? null,
            isDefault: variant.isDefault ?? idx === 0,
            isActive: variant.isActive ?? true,
            order: variant.order ?? idx,
          })),
        },
      },
      include: merchInclude,
    });

    return toMerchandiseView(created, new Date(), true);
  };

  updateMerchandise = async (id: number, body: UpdateMerchandiseDTO) => {
    const existing = await this.prisma.product.findFirst({
      where: { id, type: ProductType.MERCH, deletedAt: null },
      select: { id: true, slug: true, publishedAt: true },
    });
    if (!existing) throw new ApiError("merchandise.notFound", 404);

    if (body.slug !== undefined && body.slug.trim() !== existing.slug) {
      const slugTaken = await this.prisma.product.findUnique({
        where: { slug: body.slug.trim() },
        select: { id: true },
      });
      if (slugTaken) throw new ApiError("merchandise.slugTaken", 409);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          ...(body.slug !== undefined && { slug: body.slug.trim() }),
          ...(body.title !== undefined && { title: body.title.trim() }),
          ...(body.isFeatured !== undefined && { isFeatured: body.isFeatured }),
          ...(body.status !== undefined && {
            status: body.status,
            ...(body.status === ProductStatus.PUBLISHED && !existing.publishedAt
              ? { publishedAt: new Date() }
              : {}),
          }),
          ...(body.summary !== undefined && { summary: body.summary }),
          ...(body.description !== undefined && {
            description: body.description,
          }),
          ...(body.thumbnailUrl !== undefined && {
            thumbnailUrl: body.thumbnailUrl,
          }),
        },
      });

      if (body.categoryIds !== undefined) {
        await tx.productCategory.deleteMany({ where: { productId: id } });
        const uniqueCategoryIds = [...new Set(body.categoryIds)];
        if (uniqueCategoryIds.length > 0) {
          await tx.productCategory.createMany({
            data: uniqueCategoryIds.map((categoryId, idx) => ({
              productId: id,
              categoryId,
              isPrimary: idx === 0,
            })),
          });
        }
      }

      if (body.variants !== undefined) {
        await syncProductVariants(
          tx,
          id,
          body.variants,
          "merchandise.variantNotFound",
        );
      }

      return tx.product.findUniqueOrThrow({
        where: { id },
        include: merchInclude,
      });
    });

    return toMerchandiseView(updated, new Date(), true);
  };

  deleteMerchandise = async (id: number) => {
    const { count } = await this.prisma.product.updateMany({
      where: { id, type: ProductType.MERCH, deletedAt: null },
      data: { deletedAt: new Date(), status: ProductStatus.ARCHIVED },
    });
    if (count === 0) throw new ApiError("merchandise.notFound", 404);
    return { message: t("merchandise.deleted") };
  };
}
