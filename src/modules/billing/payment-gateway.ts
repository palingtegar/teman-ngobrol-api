import { injectable } from "tsyringe";

export interface GatewayPayment {
  providerRef: string;
  paymentUrl: string;
  expiresAt: Date;
}

/**
 * Penyedia pembayaran. Sekarang hanya MockGateway (dev); DOKU nyata mengganti kelas
 * ini tanpa mengubah CheckoutService. Notifikasi lunas dari penyedia memanggil
 * `CheckoutService.confirmPayment`. `idempotencyKey` dikirim ke penyedia supaya
 * permintaan yang diulang tidak membuat tagihan ganda.
 */
export interface PaymentGateway {
  readonly provider: string;
  createPayment(input: {
    orderPublicId: string;
    paymentNo: string;
    amount: number;
    expiresAt: Date;
    idempotencyKey: string;
    /** Halaman web yang membuka Order: checkout biasa atau halaman bayar tanpa login. */
    page?: "checkout" | "pay";
  }): Promise<GatewayPayment>;
}

export const PAYMENT_GATEWAY = "PaymentGateway";

@injectable()
export class MockGateway implements PaymentGateway {
  readonly provider = "DOKU";

  async createPayment({
    orderPublicId,
    paymentNo,
    expiresAt,
    page = "checkout",
  }: {
    orderPublicId: string;
    paymentNo: string;
    amount: number;
    expiresAt: Date;
    idempotencyKey: string;
    page?: "checkout" | "pay";
  }): Promise<GatewayPayment> {
    const base = process.env.FRONTEND_URL ?? "http://localhost:3004";
    return {
      providerRef: `MOCK-${paymentNo}-${Date.now()}`,
      paymentUrl: `${base}/${page}/${orderPublicId}`,
      expiresAt,
    };
  }
}
