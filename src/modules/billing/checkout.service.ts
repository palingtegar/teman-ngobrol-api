import { inject, injectable } from "tsyringe";
import { randomUUID } from "crypto";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { PrismaService } from "../prisma/prisma.service";
import { discountAmount } from "../promotion/promotion-rules";
import { promotionState } from "../promotion/promotion-state";
import { CHECKOUT_TTL_MS } from "./billing-constants";
import { nextNumber } from "./number-sequence";
import { lockOrder, recordOrderEvent } from "./order-events";
import { OrderLifecycleService } from "./order-lifecycle.service";
import { lockVoucher, releaseVoucher, reserveVoucher } from "./order-voucher";
import { PAYMENT_GATEWAY, PaymentGateway } from "./payment-gateway";

export { CHECKOUT_TTL_MS };

type Tx = Prisma.TransactionClient;

const orderInclude = {
  items: {
    orderBy: { id: "asc" },
  },
  voucher: { select: { code: true } },
  invoices: {
    where: { status: { in: ["ISSUED", "PAID"] } },
    select: { invoiceNo: true, status: true },
    take: 1,
  },
  payments: {
    where: { status: "PENDING" },
    orderBy: { id: "desc" },
    take: 1,
    select: { paymentUrl: true, paymentUrlExpiresAt: true },
  },
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export const toCheckoutView = (o: OrderRow, now = new Date()) => {
  const item = o.items[0];
  const pay = o.payments[0];
  return {
    publicId: o.publicId,
    orderNo: o.orderNo,
    orderType: o.orderType,
    status: o.status,
    item: item
      ? { type: item.itemType, name: item.itemName, quantity: item.quantity }
      : null,
    subtotal: o.subtotal,
    discountAmount: o.discountAmount,
    voucherAmount: o.voucherAmount,
    buyer: { name: o.buyerName, email: o.buyerEmail, phone: o.buyerPhone },
    voucherCode: o.voucher?.code ?? null,
    total: o.total,
    dueAt: o.dueAt,
    paidAt: o.paidAt,
    paymentUrl:
      pay?.paymentUrl &&
      pay.paymentUrlExpiresAt &&
      pay.paymentUrlExpiresAt > now
        ? pay.paymentUrl
        : null,
    invoice: o.invoices[0] ?? null,
  };
};

@injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    @inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  private async checkVoucher(
    db: Tx | PrismaService,
    userId: number,
    code: string,
    base: number,
    hasDiscount: boolean,
    now: Date,
  ) {
    const v = await db.voucher.findFirst({
      where: { code: code.trim().toUpperCase(), deletedAt: null },
    });
    if (!v) throw new ApiError("checkout.voucherNotFound", 404);
    if (promotionState(v, now) !== "RUNNING")
      throw new ApiError("checkout.voucherNotActive", 400);
    // Total sudah Rp 0 (mis. diskon 100%): tidak ada yang bisa dipotong, jangan
    // menghabiskan jatah voucher.
    if (base <= 0) throw new ApiError("checkout.voucherNothingToDiscount", 400);
    if (v.minSubtotal != null && base < v.minSubtotal)
      throw new ApiError("checkout.voucherMinSubtotal", 400, {
        min: v.minSubtotal,
      });
    if (hasDiscount && !v.stackWithDiscount)
      throw new ApiError("checkout.voucherNoStack", 400);
    if (v.usageLimit != null && v.usedCount >= v.usageLimit)
      throw new ApiError("checkout.voucherExhausted", 400);
    const mine = await db.voucherRedemption.count({
      where: {
        voucherId: v.id,
        userId,
        status: { in: ["RESERVED", "CONSUMED"] },
      },
    });
    if (mine >= v.perUserLimit)
      throw new ApiError("checkout.voucherUserLimit", 400);
    return {
      id: v.id,
      code: v.code,
      stackWithDiscount: v.stackWithDiscount,
      amount: discountAmount(base, v),
    };
  }

  private async openOwn(
    tx: Tx | PrismaService,
    userId: number,
    publicId: string,
  ) {
    const o = await tx.order.findUnique({ where: { publicId } });
    if (!o) throw new ApiError("checkout.orderNotFound", 404);
    if (o.createdByUserId === userId) return o;
    throw new ApiError("checkout.orderNotFound", 404);
  }

  async getOrder(userId: number, publicId: string) {
    await this.openOwn(this.prisma, userId, publicId);
    await this.expireDue(publicId);
    const o = await this.prisma.order.findUniqueOrThrow({
      where: { publicId },
      include: orderInclude,
    });
    return toCheckoutView(o);
  }

  /** Pasang voucher ke Order PENDING; total dihitung ulang dan tautan bayar diganti. */
  async attachVoucher(userId: number, publicId: string, code: string) {
    const paid = await this.prisma.$transaction(async (tx) => {
      const own = await this.openOwn(tx, userId, publicId);
      const o = (await lockOrder(tx, { id: own.id }))!;
      if (o.status !== "PENDING" || o.dueAt <= new Date())
        throw new ApiError("checkout.orderNotOpen", 409);
      if (o.voucherId) throw new ApiError("checkout.voucherAlreadySet", 409);
      await lockVoucher(tx, code);
      const base = o.subtotal - o.discountAmount;
      const v = await this.checkVoucher(
        tx,
        userId,
        code,
        base,
        o.items[0]?.discountId != null,
        new Date(),
      );
      await reserveVoucher(tx, {
        voucherId: v.id,
        userId,
        orderId: o.id,
        amount: v.amount,
      });
      await tx.payment.updateMany({
        where: { orderId: o.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });
      const updated = await tx.order.update({
        where: { id: o.id },
        data: {
          voucherId: v.id,
          voucherAmount: v.amount,
          total: base - v.amount,
        },
        include: { items: { orderBy: { id: "asc" } } },
      });
      await recordOrderEvent(tx, {
        orderId: o.id,
        type: "VOUCHER_ATTACHED",
        actorUserId: userId,
        payload: { code: v.code, amount: v.amount },
      });
      if (updated.total === 0) {
        await this.lifecycle.settlePaid(tx, updated, null, userId);
        return true;
      }
      return false;
    });
    if (!paid) await this.ensurePayment(await this.idOf(publicId), userId);
    return this.getOrder(userId, publicId);
  }

  async detachVoucher(userId: number, publicId: string) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const own = await this.openOwn(tx, userId, publicId);
      const o = (await lockOrder(tx, { id: own.id }))!;
      if (o.status !== "PENDING")
        throw new ApiError("checkout.orderNotOpen", 409);
      if (!o.voucherId) return false;
      await releaseVoucher(tx, o.id, "DETACHED");
      await tx.payment.updateMany({
        where: { orderId: o.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });
      await tx.order.update({
        where: { id: o.id },
        data: {
          voucherId: null,
          voucherAmount: 0,
          total: o.subtotal - o.discountAmount,
        },
      });
      await recordOrderEvent(tx, {
        orderId: o.id,
        type: "VOUCHER_DETACHED",
        actorUserId: userId,
      });
      return true;
    });
    if (changed) await this.ensurePayment(await this.idOf(publicId), userId);
    return this.getOrder(userId, publicId);
  }

  private idOf = async (publicId: string) =>
    (
      await this.prisma.order.findUniqueOrThrow({
        where: { publicId },
        select: { id: true },
      })
    ).id;

  async startPayment(userId: number, publicId: string) {
    const own = await this.openOwn(this.prisma, userId, publicId);
    await this.ensurePayment(own.id, userId);
    return this.getOrder(userId, publicId);
  }

  async ensurePayment(orderId: number, userId: number | null) {
    const created = await this.prisma.$transaction(async (tx) => {
      const o = (await lockOrder(tx, { id: orderId }))!;
      if (o.status !== "PENDING" || o.dueAt <= new Date())
        throw new ApiError("checkout.orderNotOpen", 409);
      if (o.total === 0) throw new ApiError("checkout.orderNotOpen", 409);
      const now = new Date();
      const live = await tx.payment.findFirst({
        where: { orderId, status: "PENDING" },
        orderBy: { id: "desc" },
      });
      if (
        live &&
        live.amount === o.total &&
        live.paymentUrl &&
        live.paymentUrlExpiresAt &&
        live.paymentUrlExpiresAt > now
      )
        return null;
      if (live)
        await tx.payment.update({
          where: { id: live.id },
          data: { status: "EXPIRED" },
        });
      const last = await tx.payment.aggregate({
        where: { orderId },
        _max: { attemptNo: true },
      });
      const pay = await tx.payment.create({
        data: {
          orderId,
          paymentNo: await nextNumber(tx, "PAY"),
          attemptNo: (last._max.attemptNo ?? 0) + 1,
          amount: o.total,
          provider: this.gateway.provider,
          idempotencyKey: randomUUID(),
          currency: o.currency,
          paidByUserId: userId,
        },
      });
      await recordOrderEvent(tx, {
        orderId,
        type: "PAYMENT_STARTED",
        actorUserId: userId,
        payload: { paymentNo: pay.paymentNo, attemptNo: pay.attemptNo },
      });
      return { pay, order: o };
    });
    if (!created) return;
    const { pay, order } = created;
    try {
      const g = await this.gateway.createPayment({
        orderPublicId: order.publicId,
        paymentNo: pay.paymentNo,
        amount: pay.amount,
        expiresAt: order.dueAt,
        idempotencyKey: pay.idempotencyKey,
        page: order.beneficiaryEmail ? "pay" : "checkout",
      });
      await this.prisma.payment.update({
        where: { id: pay.id },
        data: {
          providerRef: g.providerRef,
          paymentUrl: g.paymentUrl,
          paymentUrlExpiresAt: g.expiresAt,
        },
      });
    } catch (err) {
      await this.prisma.payment.update({
        where: { id: pay.id },
        data: { status: "FAILED", failureCode: "GATEWAY_ERROR" },
      });
      throw err;
    }
  }

  async confirmPayment(input: {
    provider: string;
    providerRef: string;
    eventId: string;
    payload: Prisma.InputJsonValue;
    signatureValid: boolean;
  }): Promise<{ result: "PROCESSED" | "IGNORED" | "FAILED" | "DUPLICATE" }> {
    const existing = await this.prisma.paymentWebhookEvent.findUnique({
      where: {
        provider_eventId: { provider: input.provider, eventId: input.eventId },
      },
    });
    if (existing && existing.status !== "FAILED")
      return { result: "DUPLICATE" };
    const event =
      existing ??
      (await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: input.provider,
          eventId: input.eventId,
          payload: input.payload,
          signatureValid: input.signatureValid,
        },
      }));
    const finish = (
      tx: Tx | PrismaService,
      status: "PROCESSED" | "IGNORED" | "FAILED",
      extra: { paymentId?: number; lastError?: string } = {},
    ) =>
      tx.paymentWebhookEvent.update({
        where: { id: event.id },
        data: {
          status,
          attempts: { increment: 1 },
          processedAt: status === "FAILED" ? null : new Date(),
          paymentId: extra.paymentId,
          lastError: extra.lastError ?? null,
        },
      });
    if (!input.signatureValid) {
      await finish(this.prisma, "IGNORED", { lastError: "signature invalid" });
      return { result: "IGNORED" };
    }
    return this.prisma.$transaction(async (tx) => {
      const pay = await tx.payment.findUnique({
        where: {
          provider_providerRef: {
            provider: input.provider,
            providerRef: input.providerRef,
          },
        },
      });
      if (!pay) {
        await finish(tx, "IGNORED", { lastError: "payment not found" });
        return { result: "IGNORED" as const };
      }
      const order = (await lockOrder(tx, { id: pay.orderId }))!;
      if (order.status === "PAID") {
        await finish(tx, "IGNORED", {
          paymentId: pay.id,
          lastError: "already paid",
        });
        return { result: "IGNORED" as const };
      }
      if (order.status !== "PENDING") {
        await finish(tx, "FAILED", {
          paymentId: pay.id,
          lastError: `order ${order.status}`,
        });
        return { result: "FAILED" as const };
      }
      await this.lifecycle.settlePaid(tx, order, pay);
      await finish(tx, "PROCESSED", { paymentId: pay.id });
      return { result: "PROCESSED" as const };
    });
  }

  async mockPay(userId: number, publicId: string) {
    if (process.env.NODE_ENV === "production")
      throw new ApiError("checkout.orderNotFound", 404);
    const o = await this.openOwn(this.prisma, userId, publicId);
    if (o.status === "PAID") return this.getOrder(userId, publicId);
    const pay = await this.prisma.payment.findFirst({
      where: { orderId: o.id, status: "PENDING" },
      orderBy: { id: "desc" },
    });
    if (!pay?.providerRef) throw new ApiError("checkout.paymentNotFound", 404);
    await this.confirmPayment({
      provider: pay.provider,
      providerRef: pay.providerRef,
      eventId: `mock:${pay.providerRef}`,
      payload: { mock: true, paymentNo: pay.paymentNo },
      signatureValid: true,
    });
    return this.getOrder(userId, publicId);
  }

  async expireDue(publicId?: string) {
    const due = await this.prisma.order.findMany({
      where: {
        status: "PENDING",
        dueAt: { lte: new Date() },
        ...(publicId && { publicId }),
      },
      select: { id: true },
    });
    let n = 0;
    for (const { id } of due) {
      await this.prisma.$transaction(async (tx) => {
        const o = await lockOrder(tx, { id });
        if (!o || o.status !== "PENDING" || o.dueAt > new Date()) return;
        await this.lifecycle.close(tx, o, "EXPIRED");
        n++;
      });
    }
    return n;
  }
}
