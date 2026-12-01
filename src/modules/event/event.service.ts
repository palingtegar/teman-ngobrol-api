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
import { coord } from "../address/address.service";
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
import { CreateEventDTO, EventAddressInputDTO } from "./dto/create-event.dto";
import {
  EVENT_CALENDAR_MAX_DAYS,
  GetEventCalendarDTO,
} from "./dto/get-event-calendar.dto";
import { GetAdminEventsDTO, GetEventsDTO } from "./dto/get-events.dto";
import { GetMyTicketsDTO } from "./dto/get-my-tickets.dto";
import { RegisterEventDTO } from "./dto/register-event.dto";
import { UpdateEventDTO } from "./dto/update-event.dto";

const eventInclude = {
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
  eventDetail: {
    include: {
      speakers: {
        orderBy: { order: "asc" as const },
      },
      addresses: {
        orderBy: [{ isPrimary: "desc" as const }, { order: "asc" as const }],
        include: {
          address: {
            include: {
              subdistrict: {
                include: {
                  district: {
                    include: {
                      city: {
                        include: { province: true },
                      },
                    },
                  },
                },
              },
            },
          },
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

type EventRow = Prisma.ProductGetPayload<{ include: typeof eventInclude }>;
type EventOrder = Prisma.ProductOrderByWithRelationInput;

const EVENT_SORT_COLUMNS: Record<string, (d: "asc" | "desc") => EventOrder> = {
  startAt: (d) => ({ eventDetail: { startAt: d } }),
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
  title: (d) => ({ title: d }),
};

type TicketOrder = Prisma.EntitlementOrderByWithRelationInput;
const TICKET_SORT_COLUMNS: Record<string, (d: "asc" | "desc") => TicketOrder> =
  {
    createdAt: (d) => ({ createdAt: d }),
    startAt: (d) => ({ product: { eventDetail: { startAt: d } } }),
  };

const computeVariantPricing = (
  variant: EventRow["variants"][number],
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
    isDefault: variant.isDefault,
    isActive: variant.isActive,
    order: variant.order,
  };
};

const toEventAddressView = (
  eventAddress: NonNullable<EventRow["eventDetail"]>["addresses"][number],
) => {
  const addr = eventAddress.address;
  const sub = addr.subdistrict;
  const city = sub.district.city;

  return {
    id: eventAddress.id,
    venueName: eventAddress.venueName,
    label: eventAddress.label,
    mapsUrl: eventAddress.mapsUrl,
    isPrimary: eventAddress.isPrimary,
    order: eventAddress.order,
    street: addr.street,
    notes: addr.notes,
    postalCode: addr.postalCode,
    latitude: coord(addr.latitude),
    longitude: coord(addr.longitude),
    subdistrict: { id: sub.id, code: sub.code, name: sub.name },
    district: {
      id: sub.district.id,
      code: sub.district.code,
      name: sub.district.name,
    },
    city: { id: city.id, code: city.code, name: city.name, type: city.type },
    province: {
      id: city.province.id,
      code: city.province.code,
      name: city.province.name,
    },
  };
};

export const toEventView = (
  row: EventRow,
  options: {
    includeMeetingUrl?: boolean;
    /** Admin: kirim juga varian non-aktif (untuk form edit). */
    includeInactiveVariants?: boolean;
    now?: Date;
  } = {},
) => {
  const now = options.now ?? new Date();
  const detail = row.eventDetail;
  const activeVariants = row.variants
    .filter((v) => v.isActive)
    .map((v) => computeVariantPricing(v, now));
  const variants = options.includeInactiveVariants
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
  const quotaTotal = hasUnlimited
    ? null
    : activeVariants.reduce((sum, v) => sum + (v.stock ?? 0), 0);
  const quotaFilled = activeVariants.reduce((sum, v) => sum + v.soldCount, 0);

  const isPast = detail ? detail.endAt <= now : false;
  const closeAt = detail?.registrationCloseAt ?? detail?.startAt ?? null;
  const registrationClosed = isPast || (closeAt ? closeAt <= now : false);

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
    title: row.title,
    summary: row.summary,
    description: row.description,
    thumbnailUrl: row.thumbnailUrl,
    publishedAt: row.publishedAt,
    format: detail?.format ?? "ONLINE",
    startAt: detail?.startAt ?? null,
    endAt: detail?.endAt ?? null,
    timezone: detail?.timezone ?? "Asia/Jakarta",
    registrationCloseAt: detail?.registrationCloseAt ?? null,
    ...(options.includeMeetingUrl
      ? {
          meetingUrl: detail?.meetingUrl ?? null,
          meetingId: detail?.meetingId ?? null,
          meetingPasscode: detail?.meetingPasscode ?? null,
        }
      : {}),
    isPast,
    registrationClosed,
    minPrice: minNormalPrice,
    effectivePrice: minEffectivePrice,
    isFree: minEffectivePrice === 0,
    quotaTotal,
    quotaFilled,
    variants,
    speakers: (detail?.speakers ?? []).map((speaker) => ({
      id: speaker.id,
      userId: speaker.userId,
      name: speaker.name,
      title: speaker.title,
      avatarUrl: speaker.avatarUrl,
      topic: speaker.topic,
      order: speaker.order,
    })),
    addresses: (detail?.addresses ?? []).map(toEventAddressView),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

@injectable()
export class EventService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
    private readonly orderLifecycleService: OrderLifecycleService,
    private readonly checkoutService: CheckoutService,
  ) {}

  // ── Publik ───────────────────────────────────────────────────────────────

  getEvents = async (dto: GetEventsDTO) => {
    const { page, take, sortBy, sortOrder, status, category, format } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const where: Prisma.ProductWhereInput = {
      type: ProductType.TICKET,
      status: ProductStatus.PUBLISHED,
      deletedAt: null,
      eventDetail: {
        is: {
          ...(format && { format }),
          ...(status === "upcoming" && { endAt: { gt: now } }),
          ...(status === "past" && { endAt: { lte: now } }),
        },
      },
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
          {
            eventDetail: {
              is: {
                speakers: {
                  some: {
                    OR: [
                      { name: { contains: search, mode: "insensitive" } },
                      { title: { contains: search, mode: "insensitive" } },
                    ],
                  },
                },
              },
            },
          },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      EVENT_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "startAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [events, count] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: eventInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: events.map((row) => toEventView(row, { now })),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };

  getEventStats = async () => {
    const now = new Date();
    // Select ringan: hanya varian & diskon aktif, tanpa join speakers/addresses/categories.
    const upcomingEvents = await this.prisma.product.findMany({
      where: {
        type: ProductType.TICKET,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
        eventDetail: { is: { endAt: { gt: now } } },
      },
      select: {
        id: true,
        variants: {
          where: { deletedAt: null, isActive: true },
          select: {
            price: true,
            stock: true,
            soldCount: true,
            discount: {
              select: {
                type: true,
                value: true,
                maxAmount: true,
                startsAt: true,
                endsAt: true,
                isActive: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });

    let freeCount = 0;
    let openSeats = 0;

    for (const event of upcomingEvents) {
      if (event.variants.length === 0) continue;

      const minEffectivePrice = Math.min(
        ...event.variants.map((variant) => {
          const activeDiscount =
            variant.discount &&
            !variant.discount.deletedAt &&
            promotionState(variant.discount, now) === "RUNNING"
              ? variant.discount
              : null;
          const off = activeDiscount
            ? discountAmount(variant.price, activeDiscount)
            : 0;
          return Math.max(0, variant.price - off);
        }),
      );
      if (minEffectivePrice === 0) freeCount++;

      const hasUnlimited = event.variants.some((v) => v.stock === null);
      if (!hasUnlimited) {
        const quotaTotal = event.variants.reduce(
          (sum, v) => sum + (v.stock ?? 0),
          0,
        );
        const quotaFilled = event.variants.reduce(
          (sum, v) => sum + v.soldCount,
          0,
        );
        openSeats += Math.max(0, quotaTotal - quotaFilled);
      }
    }

    return {
      upcomingCount: upcomingEvents.length,
      freeCount,
      openSeats,
    };
  };

  getFeaturedEvent = async () => {
    const now = new Date();
    const featured = await this.prisma.product.findFirst({
      where: {
        type: ProductType.TICKET,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
        eventDetail: { is: { endAt: { gt: now } } },
      },
      include: eventInclude,
      orderBy: [{ isFeatured: "desc" }, { eventDetail: { startAt: "asc" } }],
    });
    return featured ? toEventView(featured, { now }) : null;
  };

  getEvent = async (slugOrPublicId: string) => {
    const event = await this.prisma.product.findFirst({
      where: {
        type: ProductType.TICKET,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
        OR: [{ slug: slugOrPublicId }, { publicId: slugOrPublicId }],
      },
      include: eventInclude,
    });
    if (!event || !event.eventDetail) throw new ApiError("event.notFound", 404);
    return toEventView(event);
  };

  getEventCategories = async () => {
    const categories = await this.prisma.category.findMany({
      where: {
        parentId: null,
        isActive: true,
        deletedAt: null,
        OR: [{ productType: ProductType.TICKET }, { productType: null }],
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

  // ── Pengguna login ───────────────────────────────────────────────────────

  getMyTickets = async (userId: number, dto: GetMyTicketsDTO) => {
    const { page, take, sortBy, sortOrder, status, eventStatus } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const where: Prisma.EntitlementWhereInput = {
      userId,
      ...(status && { status }),
      product: {
        type: ProductType.TICKET,
        ...(eventStatus !== "all" && {
          eventDetail: {
            is: {
              ...(eventStatus === "upcoming" && { endAt: { gt: now } }),
              ...(eventStatus === "past" && { endAt: { lte: now } }),
            },
          },
        }),
      },
      ...(search && {
        OR: [
          { ticketCode: { contains: search, mode: "insensitive" } },
          { product: { title: { contains: search, mode: "insensitive" } } },
          {
            orderItem: {
              order: { orderNo: { contains: search, mode: "insensitive" } },
            },
          },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      TICKET_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [entitlements, count] = await Promise.all([
      this.prisma.entitlement.findMany({
        where,
        orderBy,
        ...paginationArgs,
        include: {
          product: { include: eventInclude },
          variant: { select: { id: true, name: true, price: true } },
          orderItem: {
            select: {
              order: {
                select: { publicId: true, orderNo: true, status: true },
              },
            },
          },
        },
      }),
      this.prisma.entitlement.count({ where }),
    ]);

    return {
      data: entitlements.map((entitlement) => ({
        id: entitlement.id,
        publicId: entitlement.publicId,
        ticketCode: entitlement.ticketCode,
        status: entitlement.status,
        checkedInAt: entitlement.checkedInAt,
        createdAt: entitlement.createdAt,
        variant: entitlement.variant,
        order: entitlement.orderItem.order,
        event: toEventView(entitlement.product, {
          includeMeetingUrl: true,
          now,
        }),
      })),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };

  registerEvent = async (
    userId: number,
    slugOrPublicId: string,
    body: RegisterEventDTO,
  ) => {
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

    const event = await this.prisma.product.findFirst({
      where: {
        type: ProductType.TICKET,
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
        OR: [{ slug: slugOrPublicId }, { publicId: slugOrPublicId }],
      },
      include: eventInclude,
    });
    if (!event || !event.eventDetail) {
      throw new ApiError("event.notFound", 404);
    }

    const detail = event.eventDetail;
    const closeAt = detail.registrationCloseAt ?? detail.startAt;
    if (detail.endAt <= now || closeAt <= now) {
      throw new ApiError("event.registrationClosed", 409);
    }

    const activeVariants = event.variants.filter((v) => v.isActive);
    const chosenVariant = body.variantId
      ? activeVariants.find((v) => v.id === body.variantId)
      : (activeVariants.find((v) => v.isDefault) ?? activeVariants[0]);
    if (!chosenVariant) throw new ApiError("event.variantNotFound", 404);

    const existingTicket = await this.prisma.entitlement.findFirst({
      where: {
        userId,
        productId: event.id,
        status: { in: ["ACTIVE", "USED"] },
      },
      select: { id: true },
    });
    if (existingTicket) {
      throw new ApiError("event.alreadyRegistered", 409);
    }

    const pricing = computeVariantPricing(chosenVariant, now);
    const itemName = `${event.title} — ${chosenVariant.name}`.slice(0, 150);

    const txResult = await this.prisma.$transaction(async (tx) => {
      const lockedVariants = await tx.$queryRaw<
        Array<{ id: number; stock: number | null; sold_count: number }>
      >`SELECT id, stock, sold_count FROM product_variants WHERE id = ${chosenVariant.id} FOR UPDATE`;
      const lockedVariant = lockedVariants[0];
      if (!lockedVariant) throw new ApiError("event.variantNotFound", 404);
      if (
        lockedVariant.stock !== null &&
        lockedVariant.sold_count >= lockedVariant.stock
      ) {
        throw new ApiError("event.quotaFull", 409);
      }

      const order = await tx.order.create({
        data: {
          orderNo: await nextNumber(tx, "ORD"),
          orderType: OrderType.TICKET,
          status: "PENDING",
          createdByUserId: userId,
          buyerName: user.fullName ?? user.displayName ?? null,
          buyerEmail: user.email,
          buyerPhone: user.phone ?? null,
          subtotal: pricing.price,
          discountAmount: pricing.discountAmount,
          voucherAmount: 0,
          shippingAmount: 0,
          taxAmount: 0,
          total: pricing.effectivePrice,
          dueAt: new Date(now.getTime() + CHECKOUT_TTL_MS),
          items: {
            create: {
              itemType: ItemType.TICKET,
              productId: event.id,
              variantId: chosenVariant.id,
              itemName,
              quantity: 1,
              unitPrice: pricing.price,
              discountId: pricing.discount?.id ?? null,
              discountAmount: pricing.discountAmount,
              lineTotal: pricing.effectivePrice,
            },
          },
        },
        select: { id: true, publicId: true, total: true },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        type: "ORDER_CREATED",
        to: "PENDING",
        actorUserId: userId,
        payload: { eventSlug: event.slug, variantId: chosenVariant.id },
      });

      // Voucher dari kartu beli: dinilai ulang dan ditahan di transaksi yang sama.
      const total = body.voucherCode
        ? (
            await applyVoucherToOrder(tx, {
              orderId: order.id,
              userId,
              code: body.voucherCode,
              now,
            })
          ).total
        : order.total;

      if (total === 0) {
        const lockedOrder = (await lockOrder(tx, { id: order.id }))!;
        await this.orderLifecycleService.settlePaid(
          tx,
          lockedOrder,
          null,
          userId,
        );
        const entitlement = await tx.entitlement.findFirst({
          where: { userId, productId: event.id, status: "ACTIVE" },
          orderBy: { id: "desc" },
        });
        return {
          orderId: order.id,
          orderPublicId: order.publicId,
          paidImmediately: true,
          entitlement,
        };
      }

      return {
        orderId: order.id,
        orderPublicId: order.publicId,
        paidImmediately: false,
        entitlement: null,
      };
    });

    if (!txResult.paidImmediately) {
      await this.checkoutService.ensurePayment(txResult.orderId, userId);
    }

    const orderView = await this.checkoutService.getOrder(
      userId,
      txResult.orderPublicId,
    );

    return {
      order: orderView,
      entitlement: txResult.entitlement
        ? {
            id: txResult.entitlement.id,
            publicId: txResult.entitlement.publicId,
            ticketCode: txResult.entitlement.ticketCode,
            status: txResult.entitlement.status,
            meetingUrl: detail.meetingUrl,
          }
        : null,
    };
  };

  // ── Admin ────────────────────────────────────────────────────────────────

  getAdminEvents = async (dto: GetAdminEventsDTO) => {
    const {
      page,
      take,
      sortBy,
      sortOrder,
      status,
      category,
      format,
      productStatus,
    } = dto;
    const search = dto.search?.trim();
    const now = new Date();

    const where: Prisma.ProductWhereInput = {
      type: ProductType.TICKET,
      deletedAt: null,
      ...(productStatus && { status: productStatus }),
      eventDetail: {
        is: {
          ...(format && { format }),
          ...(status === "upcoming" && { endAt: { gt: now } }),
          ...(status === "past" && { endAt: { lte: now } }),
        },
      },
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
          {
            eventDetail: {
              is: {
                speakers: {
                  some: {
                    OR: [
                      { name: { contains: search, mode: "insensitive" } },
                      { title: { contains: search, mode: "insensitive" } },
                    ],
                  },
                },
              },
            },
          },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      EVENT_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "startAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [events, count] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: eventInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: events.map((row) =>
        toEventView(row, { includeMeetingUrl: true, now }),
      ),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };

  getAdminEventStats = async () => {
    const now = new Date();
    const where: Prisma.ProductWhereInput = {
      type: ProductType.TICKET,
      deletedAt: null,
    };

    const [byStatus, featured, upcoming] = await Promise.all([
      this.prisma.product.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      }),
      this.prisma.product.count({ where: { ...where, isFeatured: true } }),
      this.prisma.product.count({
        where: { ...where, eventDetail: { is: { endAt: { gt: now } } } },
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
      upcoming,
    };
  };

  /** Kalender admin: event yang jadwalnya beririsan dengan [from, to), urut jam mulai. */
  getAdminEventCalendar = async (dto: GetEventCalendarDTO) => {
    const { from, to, productStatus } = dto;
    const days = (to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000);
    if (days <= 0 || days > EVENT_CALENDAR_MAX_DAYS)
      throw new ApiError("event.calendarRange", 400, {
        max: EVENT_CALENDAR_MAX_DAYS,
      });

    const where: Prisma.ProductWhereInput = {
      type: ProductType.TICKET,
      deletedAt: null,
      ...(productStatus && { status: productStatus }),
      eventDetail: { is: { startAt: { lt: to }, endAt: { gt: from } } },
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput[] = [
      { eventDetail: { startAt: "asc" } },
      { id: "asc" },
    ];

    const events = await this.prisma.product.findMany({
      where,
      orderBy,
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        isFeatured: true,
        eventDetail: {
          select: { format: true, startAt: true, endAt: true, timezone: true },
        },
        categories: {
          where: { isPrimary: true },
          take: 1,
          select: { category: { select: { name: true } } },
        },
      },
    });

    return {
      data: events.map((event) => ({
        id: event.id,
        slug: event.slug,
        title: event.title,
        status: event.status,
        isFeatured: event.isFeatured,
        format: event.eventDetail?.format ?? "ONLINE",
        startAt: event.eventDetail?.startAt ?? null,
        endAt: event.eventDetail?.endAt ?? null,
        timezone: event.eventDetail?.timezone ?? "Asia/Jakarta",
        category: event.categories[0]?.category.name ?? null,
      })),
    };
  };

  getAdminEvent = async (eventId: number) => {
    const event = await this.prisma.product.findFirst({
      where: { id: eventId, type: ProductType.TICKET, deletedAt: null },
      include: eventInclude,
    });
    if (!event || !event.eventDetail) throw new ApiError("event.notFound", 404);
    return toEventView(event, {
      includeMeetingUrl: true,
      includeInactiveVariants: true,
    });
  };

  createEvent = async (actorUserId: number, body: CreateEventDTO) => {
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (endAt <= startAt) throw new ApiError("event.invalidSchedule", 400);

    if (body.addresses?.length) {
      await this.assertAddressesValid(body.addresses);
    }

    const slugTaken = await this.prisma.product.findUnique({
      where: { slug: body.slug.trim() },
      select: { id: true },
    });
    if (slugTaken) throw new ApiError("event.slugTaken", 409);
    await assertVariantDiscounts(
      this.prisma,
      ProductType.TICKET,
      body.variants,
    );

    const status = body.status ?? ProductStatus.DRAFT;

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          slug: body.slug.trim(),
          type: ProductType.TICKET,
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
          eventDetail: {
            create: {
              format: body.format,
              startAt,
              endAt,
              timezone: body.timezone?.trim() || "Asia/Jakarta",
              meetingUrl: body.meetingUrl?.trim() || null,
              meetingId: body.meetingId?.trim() || null,
              meetingPasscode: body.meetingPasscode?.trim() || null,
              registrationCloseAt: body.registrationCloseAt
                ? new Date(body.registrationCloseAt)
                : null,
              speakers: body.speakers?.length
                ? {
                    create: body.speakers.map((speaker, idx) => ({
                      userId: speaker.userId ?? null,
                      name: speaker.name.trim(),
                      title: speaker.title?.trim() || null,
                      avatarUrl: speaker.avatarUrl?.trim() || null,
                      topic: speaker.topic?.trim() || null,
                      order: speaker.order ?? idx,
                    })),
                  }
                : undefined,
            },
          },
          variants: {
            create: body.variants.map((variant, idx) => ({
              name: variant.name.trim(),
              sku: variant.sku?.trim() || null,
              price: variant.price,
              discountId: variant.discountId ?? null,
              stock: variant.stock ?? null,
              isDefault: variant.isDefault ?? idx === 0,
              isActive: variant.isActive ?? true,
              order: variant.order ?? idx,
            })),
          },
        },
        select: { id: true },
      });

      if (body.addresses?.length) {
        await this.replaceEventAddresses(tx, product.id, body.addresses);
      }

      return tx.product.findUniqueOrThrow({
        where: { id: product.id },
        include: eventInclude,
      });
    });

    return toEventView(created, {
      includeMeetingUrl: true,
      includeInactiveVariants: true,
    });
  };

  updateEvent = async (eventId: number, body: UpdateEventDTO) => {
    const existing = await this.prisma.product.findFirst({
      where: { id: eventId, type: ProductType.TICKET, deletedAt: null },
      include: { eventDetail: true },
    });
    if (!existing || !existing.eventDetail) {
      throw new ApiError("event.notFound", 404);
    }

    const nextStart = body.startAt
      ? new Date(body.startAt)
      : existing.eventDetail.startAt;
    const nextEnd = body.endAt
      ? new Date(body.endAt)
      : existing.eventDetail.endAt;
    if (nextEnd <= nextStart) throw new ApiError("event.invalidSchedule", 400);

    if (body.slug !== undefined && body.slug.trim() !== existing.slug) {
      const slugTaken = await this.prisma.product.findUnique({
        where: { slug: body.slug.trim() },
        select: { id: true },
      });
      if (slugTaken) throw new ApiError("event.slugTaken", 409);
    }

    if (body.addresses?.length) {
      await this.assertAddressesValid(body.addresses);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: eventId },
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
        await tx.productCategory.deleteMany({ where: { productId: eventId } });
        const uniqueCategoryIds = [...new Set(body.categoryIds)];
        if (uniqueCategoryIds.length > 0) {
          await tx.productCategory.createMany({
            data: uniqueCategoryIds.map((categoryId, idx) => ({
              productId: eventId,
              categoryId,
              isPrimary: idx === 0,
            })),
          });
        }
      }

      await tx.eventDetail.update({
        where: { productId: eventId },
        data: {
          ...(body.format !== undefined && { format: body.format }),
          ...(body.startAt !== undefined && { startAt: nextStart }),
          ...(body.endAt !== undefined && { endAt: nextEnd }),
          ...(body.timezone !== undefined && { timezone: body.timezone }),
          ...(body.meetingUrl !== undefined && { meetingUrl: body.meetingUrl }),
          ...(body.meetingId !== undefined && { meetingId: body.meetingId }),
          ...(body.meetingPasscode !== undefined && {
            meetingPasscode: body.meetingPasscode,
          }),
          ...(body.registrationCloseAt !== undefined && {
            registrationCloseAt: body.registrationCloseAt
              ? new Date(body.registrationCloseAt)
              : null,
          }),
        },
      });

      if (body.speakers !== undefined) {
        await tx.eventSpeaker.deleteMany({
          where: { eventProductId: eventId },
        });
        if (body.speakers.length > 0) {
          await tx.eventSpeaker.createMany({
            data: body.speakers.map((speaker, idx) => ({
              eventProductId: eventId,
              userId: speaker.userId ?? null,
              name: speaker.name.trim(),
              title: speaker.title?.trim() || null,
              avatarUrl: speaker.avatarUrl?.trim() || null,
              topic: speaker.topic?.trim() || null,
              order: speaker.order ?? idx,
            })),
          });
        }
      }

      if (body.addresses !== undefined) {
        await this.replaceEventAddresses(tx, eventId, body.addresses);
      }

      if (body.variants !== undefined) {
        await syncProductVariants(
          tx,
          eventId,
          body.variants,
          "event.variantNotFound",
        );
      }

      return tx.product.findUniqueOrThrow({
        where: { id: eventId },
        include: eventInclude,
      });
    });

    return toEventView(updated, {
      includeMeetingUrl: true,
      includeInactiveVariants: true,
    });
  };

  deleteEvent = async (eventId: number) => {
    const { count } = await this.prisma.product.updateMany({
      where: { id: eventId, type: ProductType.TICKET, deletedAt: null },
      data: { deletedAt: new Date(), status: ProductStatus.ARCHIVED },
    });
    if (count === 0) throw new ApiError("event.notFound", 404);
    return { message: t("event.deleted") };
  };

  // ── Helpers ──────────────────────────────────────────────────────────────

  private assertAddressesValid = async (addresses: EventAddressInputDTO[]) => {
    for (const addr of addresses) {
      if ((addr.latitude === undefined) !== (addr.longitude === undefined)) {
        throw new ApiError("address.coordinatesPair", 400);
      }
    }
    const subdistrictIds = [...new Set(addresses.map((a) => a.subdistrictId))];
    const foundCount = await this.prisma.subdistrict.count({
      where: { id: { in: subdistrictIds } },
    });
    if (foundCount !== subdistrictIds.length) {
      throw new ApiError("geo.subdistrictNotFound", 404);
    }
  };

  private replaceEventAddresses = async (
    tx: Prisma.TransactionClient,
    eventProductId: number,
    addresses: EventAddressInputDTO[],
  ) => {
    const previousVenues = await tx.eventAddress.findMany({
      where: { eventProductId },
      select: { addressId: true },
    });
    await tx.eventAddress.deleteMany({ where: { eventProductId } });
    if (previousVenues.length > 0) {
      await tx.address.deleteMany({
        where: { id: { in: previousVenues.map((v) => v.addressId) } },
      });
    }

    for (let idx = 0; idx < addresses.length; idx++) {
      const venue = addresses[idx];
      const address = await tx.address.create({
        data: {
          street: venue.street.trim(),
          notes: venue.notes?.trim() || null,
          postalCode: venue.postalCode?.trim() || null,
          subdistrictId: venue.subdistrictId,
          latitude: venue.latitude ?? null,
          longitude: venue.longitude ?? null,
        },
        select: { id: true },
      });
      await tx.eventAddress.create({
        data: {
          eventProductId,
          addressId: address.id,
          venueName: venue.venueName.trim(),
          label: venue.label?.trim() || null,
          mapsUrl: venue.mapsUrl?.trim() || null,
          isPrimary: venue.isPrimary ?? idx === 0,
          order: venue.order ?? idx,
        },
      });
    }
  };
}
