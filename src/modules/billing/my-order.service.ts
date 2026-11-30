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

  private view = (o: Row, now = new Date()) => {
    const item = o.items[0];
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
          }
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

  private detailView = (o: DetailRow) => ({
    ...this.view(o),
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
  });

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
