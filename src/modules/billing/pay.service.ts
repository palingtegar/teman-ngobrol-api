import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { PrismaService } from "../prisma/prisma.service";
import { CheckoutService } from "./checkout.service";

const include = {
  items: {
    orderBy: { id: "asc" },
    take: 1,
    select: { itemType: true, itemName: true, quantity: true },
  },
  payments: {
    where: { status: "PENDING" },
    orderBy: { id: "desc" },
    take: 1,
    select: { paymentUrl: true, paymentUrlExpiresAt: true },
  },
} satisfies Prisma.OrderInclude;
type Row = Prisma.OrderGetPayload<{ include: typeof include }>;

const mask = (email: string) => {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
};

const toPublicView = (o: Row, now = new Date()) => {
  const item = o.items[0];
  const pay = o.payments[0];
  return {
    publicId: o.publicId,
    orderNo: o.orderNo,
    status: o.status,
    item: item
      ? { type: item.itemType, name: item.itemName, quantity: item.quantity }
      : null,
    subtotal: o.subtotal,
    discountAmount: o.discountAmount,
    total: o.total,
    currency: o.currency,
    dueAt: o.dueAt,
    paidAt: o.paidAt,
    beneficiary: o.beneficiaryEmail ? mask(o.beneficiaryEmail) : null,
    paymentUrl:
      pay?.paymentUrl &&
      pay.paymentUrlExpiresAt &&
      pay.paymentUrlExpiresAt > now
        ? pay.paymentUrl
        : null,
  };
};

/**
 * Halaman bayar tanpa login untuk pesanan buatan admin (`/pay/:publicId`).
 */
@injectable()
export class PayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
  ) {}

  private find = async (publicId: string) => {
    const o = await this.prisma.order.findFirst({
      where: { publicId, beneficiaryEmail: { not: null } },
      select: { id: true },
    });
    if (!o) throw new ApiError("checkout.orderNotFound", 404);
    return o.id;
  };

  async get(publicId: string) {
    await this.find(publicId);
    await this.checkout.expireDue(publicId);
    return toPublicView(
      await this.prisma.order.findUniqueOrThrow({
        where: { publicId },
        include,
      }),
    );
  }

  async start(publicId: string) {
    const id = await this.find(publicId);
    await this.checkout.expireDue(publicId);
    await this.checkout.ensurePayment(id, null);
    return this.get(publicId);
  }

  async mockPay(publicId: string) {
    if (process.env.NODE_ENV === "production")
      throw new ApiError("checkout.orderNotFound", 404);
    const id = await this.find(publicId);
    const pay = await this.prisma.payment.findFirst({
      where: { orderId: id, status: "PENDING" },
      orderBy: { id: "desc" },
    });
    if (!pay?.providerRef) throw new ApiError("checkout.paymentNotFound", 404);
    await this.checkout.confirmPayment({
      provider: pay.provider,
      providerRef: pay.providerRef,
      eventId: `mock:${pay.providerRef}`,
      payload: { mock: true, paymentNo: pay.paymentNo },
      signatureValid: true,
    });
    return this.get(publicId);
  }
}
