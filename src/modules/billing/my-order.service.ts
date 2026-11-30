import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { GetMyOrdersDTO } from "./dto/get-my-orders.dto";

type MyOrderSort = Prisma.OrderOrderByWithRelationInput;
const MY_ORDER_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => MyOrderSort
> = {
  createdAt: (d) => ({ createdAt: d }),
  total: (d) => ({ total: d }),
  paidAt: (d) => ({ paidAt: { sort: d, nulls: "last" } }),
};

const include = {
  items: {
    orderBy: { id: "asc" },
    take: 1,
    select: {
      itemType: true,
      itemName: true,
      quantity: true,
      product: {
        select: {
          slug: true,
          title: true,
          eventDetail: {
            select: {
              startAt: true,
              endAt: true,
              timezone: true,
              format: true,
              meetingUrl: true,
              meetingId: true,
              meetingPasscode: true,
              addresses: {
                where: { isPrimary: true },
                take: 1,
                select: {
                  label: true,
                  address: {
                    select: {
                      subdistrict: {
                        select: {
                          district: {
                            select: { city: { select: { name: true } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          _count: { select: { assets: true } },
        },
      },
      variant: {
        select: {
          name: true,
          weightGram: true,
        },
      },
      entitlements: {
        take: 5,
        orderBy: { id: "asc" },
        select: {
          ticketCode: true,
          status: true,
          checkedInAt: true,
        },
      },
    },
  },
  invoices: {
    where: { status: { in: ["ISSUED", "PAID"] } },
    select: { invoiceNo: true, status: true },
    take: 1,
  },
} satisfies Prisma.OrderInclude;
type Row = Prisma.OrderGetPayload<{ include: typeof include }>;

const detailInclude = {
  ...include,
  voucher: { select: { code: true } },
  redemption: { select: { status: true, discountAmount: true } },
  items: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      itemType: true,
      itemName: true,
      quantity: true,
      unitPrice: true,
      discountAmount: true,
      lineTotal: true,
      product: {
        select: {
          slug: true,
          title: true,
          eventDetail: {
            select: {
              startAt: true,
              endAt: true,
              timezone: true,
              format: true,
              meetingUrl: true,
              meetingId: true,
              meetingPasscode: true,
              addresses: {
                orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
                select: {
                  id: true,
                  label: true,
                  isPrimary: true,
                  address: {
                    select: {
                      street: true,
                      postalCode: true,
                      latitude: true,
                      longitude: true,
                      subdistrict: {
                        select: {
                          name: true,
                          district: {
                            select: {
                              name: true,
                              city: {
                                select: {
                                  name: true,
                                  province: { select: { name: true } },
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
          },
          assets: {
            orderBy: { order: "asc" },
            select: {
              id: true,
              kind: true,
              title: true,
              externalUrl: true,
              fileKey: true,
              mimeType: true,
              sizeBytes: true,
            },
          },
          _count: { select: { assets: true } },
        },
      },
      variant: include.items.select.variant,
      entitlements: {
        orderBy: { id: "asc" },
        select: {
          publicId: true,
          ticketCode: true,
          status: true,
          checkedInAt: true,
          expiresAt: true,
        },
      },
    },
  },
  payments: {
    orderBy: { attemptNo: "desc" },
    select: {
      id: true,
      attemptNo: true,
      method: true,
      status: true,
      amount: true,
      createdAt: true,
      paidAt: true,
    },
  },
  invoices: {
    where: { status: { not: "VOID" } },
    orderBy: { id: "desc" },
    select: {
      id: true,
      invoiceNo: true,
      status: true,
      total: true,
      issuedAt: true,
      paidAt: true,
    },
  },
  events: {
    where: {
      eventType: {
        in: [
          "ORDER_CREATED",
          "VOUCHER_ATTACHED",
          "VOUCHER_DETACHED",
          "PAYMENT_CONFIRMED",
          "INVOICE_ISSUED",
          "CANCELED",
          "EXPIRED",
        ],
      },
    },
    orderBy: { id: "desc" },
    select: { id: true, eventType: true, createdAt: true },
  },
} satisfies Prisma.OrderInclude;
type DetailRow = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;

/**
 * Pesanan milik pengguna: yang ia buat (pembeli) atau yang dibuatkan admin untuknya (beneficiaryEmail).
 */
@injectable()
export class MyOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  private extractShipping = (
    snapshot: Prisma.JsonValue | null,
    weightGram: number | null,
  ) => {
    const raw =
      snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
        ? (snapshot as Record<string, unknown>)
        : null;
    const str = (v: unknown) =>
      typeof v === "string" && v.trim() ? v.trim() : null;
    const nestedName = (v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? str((v as Record<string, unknown>).name)
        : str(v);
    return {
      label: raw ? str(raw.label) : null,
      recipientName: raw ? str(raw.recipientName) : null,
      city: raw ? nestedName(raw.city) : null,
      province: raw ? nestedName(raw.province) : null,
      weightGram,
    };
  };

  private view = (o: Row, now = new Date()) => {
    const item = o.items[0];
    const eventDetail = item?.product?.eventDetail ?? null;
    const primaryVenue = eventDetail?.addresses[0] ?? null;
    const entitlements = item?.entitlements ?? [];
    const ticketCodes = entitlements
      .map((e) => e.ticketCode)
      .filter((c): c is string => Boolean(c));
    const totalWeightGram =
      item?.variant?.weightGram != null
        ? item.variant.weightGram * item.quantity
        : null;

    return {
      publicId: o.publicId,
      orderNo: o.orderNo,
      orderType: o.orderType,
      status: o.status,
      item: item
        ? {
            type: item.itemType,
            name: item.itemName,
            quantity: item.quantity,
            productSlug: item.product?.slug ?? null,
            productTitle: item.product?.title ?? null,
            variantName: item.variant?.name ?? null,
          }
        : null,
      ticket:
        o.orderType === "TICKET"
          ? {
              startAt: eventDetail?.startAt ?? null,
              endAt: eventDetail?.endAt ?? null,
              timezone: eventDetail?.timezone ?? "Asia/Jakarta",
              format: eventDetail?.format ?? null,
              meetingUrl:
                o.status === "PAID" ? (eventDetail?.meetingUrl ?? null) : null,
              venueLabel: primaryVenue?.label ?? null,
              venueCity:
                primaryVenue?.address?.subdistrict?.district?.city?.name ??
                null,
              ticketCodes,
              checkedIn: entitlements.some((e) => e.checkedInAt !== null),
            }
          : null,
      digital:
        o.orderType === "DIGITAL_PRODUCT"
          ? {
              assetCount: item?.product?._count?.assets ?? 0,
              accessActive:
                o.status === "PAID" &&
                entitlements.some((e) => e.status === "ACTIVE"),
            }
          : null,
      shipping:
        o.orderType === "MERCH"
          ? this.extractShipping(o.shippingAddressSnapshot, totalWeightGram)
          : null,
      total: o.total,
      currency: o.currency,
      createdAt: o.createdAt,
      dueAt: o.dueAt,
      paidAt: o.paidAt,
      invoice: o.invoices[0] ?? null,
      managed: o.beneficiaryEmail !== null,
      canPay: o.status === "PENDING" && o.dueAt > now,
    };
  };

  private emailOf = async (userId: number) =>
    (
      await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true },
      })
    ).email.toLowerCase();

  private ownedBy = (
    userId: number,
    email: string,
  ): Prisma.OrderWhereInput => ({
    OR: [{ createdByUserId: userId }, { beneficiaryEmail: email }],
  });

  getMyOrder = async (userId: number, publicId: string) => {
    const email = await this.emailOf(userId);
    const o = await this.prisma.order.findFirst({
      where: { publicId, ...this.ownedBy(userId, email) },
      include: detailInclude,
    });
    if (!o) throw new ApiError("checkout.orderNotFound", 404);
    return this.detailView(o);
  };

  private extractShippingAddress = (snapshot: Prisma.JsonValue | null) => {
    const raw =
      snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
        ? (snapshot as Record<string, unknown>)
        : null;
    if (!raw) return null;
    const str = (v: unknown) =>
      typeof v === "string" && v.trim() ? v.trim() : null;
    const nestedName = (v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? str((v as Record<string, unknown>).name)
        : str(v);
    return {
      label: str(raw.label),
      recipientName: str(raw.recipientName),
      phone: str(raw.phone) ?? str(raw.recipientPhone),
      addressLine: str(raw.street) ?? str(raw.addressLine),
      subdistrict: nestedName(raw.subdistrict),
      district: nestedName(raw.district),
      city: nestedName(raw.city),
      province: nestedName(raw.province),
      postalCode: str(raw.postalCode),
    };
  };

  private detailView = (o: DetailRow) => {
    const firstItem = o.items[0];
    const eventDetail = firstItem?.product?.eventDetail ?? null;
    const isPaid = o.status === "PAID";

    return {
      ...this.view(o),
      subtotal: o.subtotal,
      discountAmount: o.discountAmount,
      voucherAmount: o.voucherAmount,
      shippingAmount: o.shippingAmount,
      taxAmount: o.taxAmount,
      shippingAddress:
        o.orderType === "MERCH"
          ? this.extractShippingAddress(o.shippingAddressSnapshot)
          : null,
      ticketDetail:
        o.orderType === "TICKET"
          ? {
              productSlug: firstItem?.product?.slug ?? null,
              productTitle:
                firstItem?.product?.title ?? firstItem?.itemName ?? null,
              startAt: eventDetail?.startAt ?? null,
              endAt: eventDetail?.endAt ?? null,
              timezone: eventDetail?.timezone ?? "Asia/Jakarta",
              format: eventDetail?.format ?? null,
              meetingUrl: isPaid ? (eventDetail?.meetingUrl ?? null) : null,
              meetingId: isPaid ? (eventDetail?.meetingId ?? null) : null,
              meetingPasscode: isPaid
                ? (eventDetail?.meetingPasscode ?? null)
                : null,
              venues: (eventDetail?.addresses ?? []).map((a) => ({
                id: a.id,
                label: a.label,
                isPrimary: a.isPrimary,
                addressLine: a.address.street,
                postalCode: a.address.postalCode,
                subdistrict: a.address.subdistrict?.name ?? null,
                district: a.address.subdistrict?.district?.name ?? null,
                city: a.address.subdistrict?.district?.city?.name ?? null,
                province:
                  a.address.subdistrict?.district?.city?.province?.name ?? null,
                latitude: a.address.latitude ? Number(a.address.latitude) : null,
                longitude: a.address.longitude
                  ? Number(a.address.longitude)
                  : null,
              })),
              entitlements: o.items.flatMap((i) =>
                i.entitlements.map((e) => ({
                  publicId: e.publicId,
                  ticketCode: e.ticketCode,
                  status: e.status,
                  checkedInAt: e.checkedInAt,
                  variantName: i.variant?.name ?? null,
                })),
              ),
            }
          : null,
      digitalAssets:
        o.orderType === "DIGITAL_PRODUCT"
          ? (firstItem?.product?.assets ?? []).map((a) => ({
              id: a.id,
              kind: a.kind,
              title: a.title,
              mimeType: a.mimeType,
              sizeBytes: a.sizeBytes,
              externalUrl: isPaid ? a.externalUrl : null,
              fileKey: isPaid ? a.fileKey : null,
            }))
          : [],
      voucher: o.voucher
        ? {
            code: o.voucher.code,
            status: o.redemption?.status ?? null,
            amount: o.redemption?.discountAmount ?? o.voucherAmount,
          }
        : null,
      buyer: { name: o.buyerName, email: o.buyerEmail, phone: o.buyerPhone },
      items: o.items.map((i) => ({
        id: i.id,
        itemType: i.itemType,
        name: i.itemName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountAmount: i.discountAmount,
        lineTotal: i.lineTotal,
      })),
      payments: o.payments,
      invoices: o.invoices,
      events: o.events.map((e) => ({
        id: e.id,
        type: e.eventType,
        createdAt: e.createdAt,
      })),
    };
  };

  getMyOrders = async (userId: number, dto: GetMyOrdersDTO) => {
    const { page, take, sortBy, sortOrder, status, orderType } = dto;
    const search = dto.search?.trim();
    const email = await this.emailOf(userId);
    const now = new Date();

    const where: Prisma.OrderWhereInput = {
      ...this.ownedBy(userId, email),
      ...(status?.length && { status: { in: status } }),
      ...(orderType?.length && { orderType: { in: orderType } }),
      ...(search && {
        OR: [
          { orderNo: { contains: search, mode: "insensitive" } },
          {
            items: {
              some: { itemName: { contains: search, mode: "insensitive" } },
            },
          },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      MY_ORDER_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs = {
      skip: (page - 1) * take,
      take,
    };

    const [orders, count] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      data: orders.map((order) => this.view(order, now)),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };
}
