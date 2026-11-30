import "reflect-metadata";
import argon2 from "argon2";
import { PinPolicy } from "../../generated/prisma/client";
import { Context, createMockContext, MockContext } from "../../../test/context";
import { mockUser } from "../../../test/fixtures/user.fixture";
import { PinService } from "./pin.service";

describe("PinService", () => {
  let mockCtx: MockContext;
  let ctx: Context;
  let otpService: any;
  let mailService: any;
  let pinService: PinService;
  let pinHash: string;

  beforeAll(async () => {
    pinHash = await argon2.hash("482913");
  });

  beforeEach(() => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    otpService = {
      generateOtp: jest.fn().mockResolvedValue("123456"),
      verifyOtp: jest.fn().mockResolvedValue(undefined),
    };
    mailService = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    pinService = new PinService(ctx.prisma as any, otpService, mailService);
  });

  describe("isRequired", () => {
    it("false kalau PIN belum di-set", () => {
      expect(pinService.isRequired(mockUser(), true)).toBe(false);
      expect(pinService.isRequired(mockUser(), false)).toBe(false);
    });

    it("ALWAYS → selalu true", () => {
      const u = mockUser({ pinHash: "x", pinPolicy: PinPolicy.ALWAYS });
      expect(pinService.isRequired(u, true)).toBe(true);
    });

    it("NEW_DEVICE → hanya kalau device belum dipercaya", () => {
      const u = mockUser({ pinHash: "x", pinPolicy: PinPolicy.NEW_DEVICE });
      expect(pinService.isRequired(u, true)).toBe(false);
      expect(pinService.isRequired(u, false)).toBe(true);
    });
  });

  describe("verify", () => {
    it("PIN benar → reset counter kalau sebelumnya ada kegagalan", async () => {
      const u = mockUser({ pinHash, pinFailedAttempts: 2 });
      mockCtx.prisma.user.update.mockResolvedValueOnce(u);

      await expect(pinService.verify(u, "482913")).resolves.toBeUndefined();
      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith({
        where: { id: u.id },
        data: { pinFailedAttempts: 0, pinLockedUntil: null },
      });
    });

    it("PIN salah → 401, counter naik", async () => {
      const u = mockUser({ pinHash, pinFailedAttempts: 1 });
      mockCtx.prisma.user.update.mockResolvedValueOnce(u);

      await expect(pinService.verify(u, "000000")).rejects.toMatchObject({
        status: 401,
      });
      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith({
        where: { id: u.id },
        data: { pinFailedAttempts: 2 },
      });
    });

    it("kegagalan ke-5 → 423 dan pinLockedUntil di-set", async () => {
      const u = mockUser({ pinHash, pinFailedAttempts: 4 });
      mockCtx.prisma.user.update.mockResolvedValueOnce(u);

      await expect(pinService.verify(u, "000000")).rejects.toMatchObject({
        status: 423,
      });
      const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
      expect(data.pinFailedAttempts).toBe(0);
      expect(data.pinLockedUntil).toBeInstanceOf(Date);
    });

    it("masih terkunci → 423 tanpa membandingkan PIN", async () => {
      const u = mockUser({
        pinHash,
        pinLockedUntil: new Date(Date.now() + 60_000),
      });
      await expect(pinService.verify(u, "482913")).rejects.toMatchObject({
        status: 423,
      });
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    it("PIN belum aktif → 400", async () => {
      await expect(
        pinService.verify(mockUser(), "482913"),
      ).rejects.toMatchObject({
        status: 400,
      });
    });
  });

  describe("setPin", () => {
    it("menolak PIN lemah", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(mockUser());
      await expect(pinService.setPin(1, "123456")).rejects.toMatchObject({
        status: 400,
      });
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    it("aktifkan pertama kali: tanpa OTP, simpan hash, kirim email", async () => {
      const u = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(u);
      mockCtx.prisma.user.update.mockResolvedValueOnce(u);

      const result = await pinService.setPin(u.id, "482913");

      expect(otpService.verifyOtp).not.toHaveBeenCalled();
      const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
      expect(await argon2.verify(data.pinHash, "482913")).toBe(true);
      expect(data.pinPolicy).toBe(PinPolicy.ALWAYS);
      expect(result.message).toMatch(/diaktifkan/);
      expect(mailService.sendEmail).toHaveBeenCalled();
    });

    it("ganti PIN tanpa currentPin → 400", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash }),
      );
      await expect(pinService.setPin(1, "135790")).rejects.toMatchObject({
        status: 400,
      });
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    it("ganti PIN dengan currentPin salah → 401", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash }),
      );
      mockCtx.prisma.user.update.mockResolvedValue(mockUser({ pinHash }));
      await expect(
        pinService.setPin(1, "135790", "999111"),
      ).rejects.toMatchObject({ status: 401 });
    });

    it("ganti PIN dengan currentPin benar → hash baru tersimpan", async () => {
      const u = mockUser({ pinHash });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(u);
      mockCtx.prisma.user.update.mockResolvedValueOnce(u);

      const result = await pinService.setPin(u.id, "135790", "482913");

      const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
      expect(await argon2.verify(data.pinHash, "135790")).toBe(true);
      expect(result.message).toMatch(/diubah|diganti/i);
    });
  });

  describe("removePin", () => {
    it("400 kalau PIN belum aktif", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(mockUser());
      await expect(pinService.removePin(1, "123456")).rejects.toMatchObject({
        status: 400,
      });
    });

    it("PIN salah → 401 dan PIN tidak dihapus", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash }),
      );
      mockCtx.prisma.user.update.mockResolvedValue(mockUser({ pinHash }));
      await expect(pinService.removePin(1, "999111")).rejects.toMatchObject({
        status: 401,
      });
    });

    it("sukses: null-kan pinHash dan reset policy", async () => {
      const u = mockUser({ pinHash });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(u);
      mockCtx.prisma.user.update.mockResolvedValueOnce(u);

      await pinService.removePin(u.id, "482913");

      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            pinHash: null,
            pinPolicy: PinPolicy.ALWAYS,
          }),
        }),
      );
    });
  });

  describe("updatePolicy", () => {
    it("butuh PIN benar", async () => {
      const u = mockUser({ pinHash });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(u);
      mockCtx.prisma.user.update.mockResolvedValue(u);

      await expect(
        pinService.updatePolicy(u.id, "000000", PinPolicy.NEW_DEVICE),
      ).rejects.toMatchObject({ status: 401 });
    });
  });
});
