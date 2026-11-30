import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { GetOrdersDTO } from "./dto/get-orders.dto";
import { lockOrder } from "./order-events";
import { OrderLifecycleService } from "./order-lifecycle.service";

const listInclude = {
  createdBy: { select: { id: true, email: true, fullName: true } },
  items: {
    orderBy: { id: "asc" },
    take: 1,
    select: {
      itemType: true,
      itemName: true,
      quantity: true,
    },
  },
  payments: {
    orderBy: { id: "desc" },
    select: { method: true, status: true, attemptNo: true },
  },
  invoices: {
    where: { status: { in: ["ISSUED", "PAID"] } },
    select: { invoiceNo: true, status: true },
    take: 1,
  },
} satisfies Prisma.OrderInclude;
type ListRow = Prisma.OrderGetPayload<{ include: typeof listInclude }>;

const toListView = (o: ListRow) => {
  const item = o.items[0];
  const last = o.payments[0];
  return {
    id: o.id,
    publicId: o.publicId,
    orderNo: o.orderNo,
    orderType: o.orderType,
    status: o.status,
    beneficiaryEmail: o.beneficiaryEmail,
    source: o.beneficiaryEmail ? ("MANAGED" as const) : ("SELF" as const),
    buyer: {
      name: o.buyerName,
      email: o.buyerEmail,
      phone: o.buyerPhone,
      user: o.createdBy,
    },
    item: item
      ? {
          type: item.itemType,
          name: item.itemName,
          quantity: item.quantity,
        }
      : null,
    total: o.total,
    currency: o.currency,
    lastPayment: last
      ? {
          method: last.method,
          status: last.status,
          attempts: o.payments.length,
        }
      : null,
    invoice: o.invoices[0] ?? null,
    createdAt: o.createdAt,
    dueAt: o.dueAt,
    paidAt: o.paidAt,
  };
};

type Order = Prisma.OrderOrderByWithRelationInput;
const COLUMNS: Record<string, (d: "asc" | "desc") => Order> = {
  createdAt: (d) => ({ createdAt: d }),
  total: (d) => ({ total: d }),
  paidAt: (d) => ({ paidAt: { sort: d, nulls: "last" } }),
};

const detailInclude = {
  createdBy: { select: { id: true, email: true, fullName: true } },
  voucher: { select: { id: true, code: true } },
  redemption: { select: { status: true, discountAmount: true } },
  items: {
    orderBy: { id: "asc" },
  },
  payments: { orderBy: { attemptNo: "desc" } },
  invoices: { orderBy: { id: "desc" } },
  events: {
    orderBy: { id: "desc" },
    include: { actor: { select: { id: true, email: true } } },
  },
} satisfies Prisma.OrderInclude;
type DetailRow = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;

const toDetailView = (o: DetailRow) => ({
  ...toListView({
    ...o,
    items: o.items.slice(0, 1).map((i) => ({
      itemType: i.itemType,
      quantity: i.quantity,
      itemName: i.itemName,
    })),
    payments: o.payments,
    invoices: o.invoices.filter((i) => i.status !== "VOID").slice(0, 1),
  }),
  subtotal: o.subtotal,
  discountAmount: o.discountAmount,
  voucherAmount: o.voucherAmount,
  taxAmount: o.taxAmount,
  voucher: o.voucher
    ? {
        code: o.voucher.code,
        status: o.redemption?.status ?? null,
        amount: o.redemption?.discountAmount ?? o.voucherAmount,
      }
    : null,
  items: o.items.map((i) => ({
    id: i.id,
    itemType: i.itemType,
    name: i.itemName,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    discountAmount: i.discountAmount,
    lineTotal: i.lineTotal,
  })),
  payments: o.payments.map((p) => ({
    id: p.id,
    paymentNo: p.paymentNo,
    attemptNo: p.attemptNo,
    method: p.method,
    status: p.status,
    amount: p.amount,
    provider: p.provider,
    providerRef: p.providerRef,
    failureCode: p.failureCode,
    createdAt: p.createdAt,
    paidAt: p.paidAt,
  })),
  invoices: o.invoices.map((i) => ({
    id: i.id,
    invoiceNo: i.invoiceNo,
    status: i.status,
    total: i.total,
    issuedAt: i.issuedAt,
    paidAt: i.paidAt,
    supersedesInvoiceId: i.supersedesInvoiceId,
  })),
  events: o.events.map((e) => ({
    id: e.id,
    type: e.eventType,
    from: e.fromStatus,
    to: e.toStatus,
    actor: e.actor,
    payload: e.payload,
    createdAt: e.createdAt,
  })),
});

/** Dashboard Pesanan: daftar, detail, batalkan, dan terbit ulang Invoice (ADMIN, SUPERADMIN). */
@injectable()
export class OrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
    private readonly orderLifecycleService: OrderLifecycleService,
  ) {}

  getOrders = async (dto: GetOrdersDTO) => {
    const {
      page,
      take,
      sortBy,
      sortOrder,
      status,
      orderType,
      source,
      createdFrom,
      createdTo,
    } = dto;
    const search = dto.search?.trim();

    const where: Prisma.OrderWhereInput = {
      ...(status?.length && { status: { in: status } }),
      ...(orderType?.length && { orderType: { in: orderType } }),
      ...(source && {
        beneficiaryEmail: source === "MANAGED" ? { not: null } : null,
      }),
      ...((createdFrom || createdTo) && {
        createdAt: {
          ...(createdFrom && { gte: createdFrom }),
          ...(createdTo && { lte: createdTo }),
        },
      }),
      ...(search && {
        OR: [
          { orderNo: { contains: search, mode: "insensitive" } },
          { buyerName: { contains: search, mode: "insensitive" } },
          { buyerEmail: { contains: search, mode: "insensitive" } },
          { beneficiaryEmail: { contains: search, mode: "insensitive" } },
          { createdBy: { email: { contains: search, mode: "insensitive" } } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      COLUMNS,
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
        include: listInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      data: orders.map(toListView),
      meta: this.paginationService.generateMeta({
        page,
        take,
        count,
      }),
    };
  };

  getOrder = async (id: number) => {
    const row = await this.prisma.order.findUnique({
      where: { id },
      include: detailInclude,
    });
    if (!row) throw new ApiError("order.notFound", 404);
    return toDetailView(row);
  };

  getOrderByPublicId = async (publicId: string) => {
    const row = await this.prisma.order.findUnique({
      where: { publicId },
      include: detailInclude,
    });
    if (!row) throw new ApiError("order.notFound", 404);
    return toDetailView(row);
  };

  cancelOrder = async (id: number, actorUserId: number) => {
    await this.prisma.$transaction(async (tx) => {
      const o = await lockOrder(tx, { id });
      if (!o) throw new ApiError("order.notFound", 404);
      if (o.status !== "PENDING")
        throw new ApiError("order.notCancelable", 409);
      await this.orderLifecycleService.close(tx, o, "CANCELED", actorUserId);
    });
    return this.getOrder(id);
  };

  reissueInvoice = async (id: number, actorUserId: number) => {
    await this.prisma.$transaction(async (tx) => {
      const o = await lockOrder(tx, { id });
      if (!o) throw new ApiError("order.notFound", 404);
      await this.orderLifecycleService.reissueInvoice(tx, o, actorUserId);
    });
    return this.getOrder(id);
  };
}
