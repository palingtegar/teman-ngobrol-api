import "reflect-metadata";
import {
  OtpPurpose,
  PinPolicy,
  UserStatus,
} from "../../generated/prisma/client";
import { Context, createMockContext, MockContext } from "../../../test/context";
import { mockUser } from "../../../test/fixtures/user.fixture";
import argon2 from "argon2";
import { AuthService } from "./auth.service";
import { TokenService } from "./token.service";

describe("AuthService (OTP + password cadangan + PIN)", () => {
  let mockCtx: MockContext;
  let ctx: Context;
  let tokenService: TokenService;
  let otpService: any;
  let mailService: any;
  let sessionService: any;
  let pinService: any;
  let deviceService: any;
  let authService: AuthService;

  const tokens = { accessToken: "access", refreshToken: "refresh" };

  beforeEach(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? "test";
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    tokenService = new TokenService();
    otpService = {
      generateOtp: jest.fn().mockResolvedValue("111111"),
      verifyOtp: jest.fn().mockResolvedValue(undefined),
      generateOtpForEmail: jest.fn().mockResolvedValue("123456"),
      verifyOtpForEmail: jest.fn().mockResolvedValue(undefined),
    };
    mailService = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    sessionService = {
      issueAuthTokens: jest.fn().mockResolvedValue(tokens),
      revokeAll: jest.fn().mockResolvedValue(undefined),
    };
    pinService = {
      isRequired: jest.fn().mockReturnValue(false),
      verify: jest.fn().mockResolvedValue(undefined),
      resetPin: jest.fn().mockResolvedValue(undefined),
    };
    deviceService = {
      isTrusted: jest.fn().mockResolvedValue(false),
      hasAny: jest.fn().mockResolvedValue(false),
      trust: jest.fn().mockResolvedValue(undefined),
      revokeAll: jest.fn().mockResolvedValue(undefined),
    };
    authService = new AuthService(
      ctx.prisma as any,
      tokenService,
      otpService,
      mailService,
      sessionService,
      pinService,
      deviceService,
    );
    mockCtx.prisma.loginAttempt.create.mockResolvedValue({} as any);
    mockCtx.prisma.loginAttempt.findFirst.mockResolvedValue(null);
    mockCtx.prisma.loginAttempt.findMany.mockResolvedValue([]);
  });

  afterEach(() => jest.restoreAllMocks());

  describe("identify", () => {
    it("akun aktif → OTP LOGIN, mode LOGIN", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(mockUser());
      const res = await authService.identify("a@x.com");
      expect(res).toEqual({ mode: "LOGIN" });
      expect(otpService.generateOtpForEmail).toHaveBeenCalledWith(
        "a@x.com",
        OtpPurpose.LOGIN,
      );
      expect(mailService.sendEmail.mock.calls[0][2]).toBe("otp");
    });

    it("email baru → OTP REGISTER, mode REGISTER", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(null);
      const res = await authService.identify("b@x.com");
      expect(res).toEqual({ mode: "REGISTER" });
      expect(otpService.generateOtpForEmail).toHaveBeenCalledWith(
        "b@x.com",
        OtpPurpose.REGISTER,
      );
    });

    it("akun soft-deleted → mode REGISTER (daftar ulang)", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(
        mockUser({ deletedAt: new Date(), status: UserStatus.INACTIVE }),
      );
      expect(await authService.identify("c@x.com")).toEqual({
        mode: "REGISTER",
      });
    });

    it("akun SUSPENDED → 403 tanpa kirim OTP", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(
        mockUser({ status: UserStatus.SUSPENDED }),
      );
      await expect(authService.identify("s@x.com")).rejects.toMatchObject({
        status: 403,
      });
      expect(otpService.generateOtpForEmail).not.toHaveBeenCalled();
    });
  });

  describe("verifyLoginOtp", () => {
    it("OTP salah → catat FAILED OTP_INVALID dan lempar ulang", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      otpService.verifyOtpForEmail.mockRejectedValueOnce(
        Object.assign(new Error("x"), { status: 400 }),
      );

      await expect(
        authService.verifyLoginOtp({ email: user.email, code: "000000" }),
      ).rejects.toMatchObject({ status: 400 });
      expect(mockCtx.prisma.loginAttempt.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "FAILED",
            failureReason: "OTP_INVALID",
          }),
        }),
      );
    });

    it("tanpa PIN → token langsung, device dipercaya, attempt SUCCESS", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);

      const res = await authService.verifyLoginOtp({
        email: user.email,
        code: "123456",
        deviceId: "dev-1",
        deviceLabel: "Laptop",
      });

      expect(res).toMatchObject({
        pinRequired: false,
        ...tokens,
        email: user.email,
      });
      expect(res).not.toHaveProperty("pinHash");
      expect(deviceService.trust).toHaveBeenCalledWith(
        user.id,
        expect.objectContaining({ deviceId: "dev-1" }),
        expect.anything(),
      );
      expect(mockCtx.prisma.loginAttempt.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "SUCCESS" }),
        }),
      );
    });

    it("PIN diminta → pinToken berisi id & device, tanpa token sesi", async () => {
      const user = mockUser({ pinHash: "h", pinPolicy: PinPolicy.ALWAYS });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      pinService.isRequired.mockReturnValueOnce(true);

      const res = await authService.verifyLoginOtp({
        email: user.email,
        code: "123456",
        deviceId: "dev-9",
      });

      expect(res.pinRequired).toBe(true);
      const payload = tokenService.verifyToken<any>(
        (res as any).pinToken,
        process.env.JWT_SECRET!,
      );
      expect(payload).toMatchObject({
        id: user.id,
        purpose: "PIN_CHALLENGE",
        deviceId: "dev-9",
      });
      expect(sessionService.issueAuthTokens).not.toHaveBeenCalled();
    });

    it("device baru saat sudah punya device lain → email pemberitahuan", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      deviceService.isTrusted.mockResolvedValue(false);
      deviceService.hasAny.mockResolvedValue(true);

      await authService.verifyLoginOtp({
        email: user.email,
        code: "123456",
        deviceId: "new",
      });
      await new Promise((r) => setImmediate(r));

      expect(mailService.sendEmail).toHaveBeenCalledWith(
        user.email,
        expect.stringMatching(/perangkat baru/i),
        "notification",
        expect.anything(),
        "id",
      );
    });

    it("email perangkat baru memakai bahasa akun, bukan bahasa request", async () => {
      const user = mockUser({ locale: "en" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      deviceService.isTrusted.mockResolvedValue(false);
      deviceService.hasAny.mockResolvedValue(true);

      // Request berjalan dalam bahasa Indonesia (default di luar konteks).
      await authService.verifyLoginOtp({
        email: user.email,
        code: "123456",
        deviceId: "new",
      });
      await new Promise((r) => setImmediate(r));

      expect(mailService.sendEmail).toHaveBeenCalledWith(
        user.email,
        expect.stringMatching(/new device/i),
        "notification",
        expect.objectContaining({
          title: expect.stringMatching(/new device/i),
        }),
        "en",
      );
    });

    it("login pertama (belum ada device) → tidak ada email perangkat baru", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      await authService.verifyLoginOtp({
        email: user.email,
        code: "123456",
        deviceId: "first",
      });
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });
  });

  describe("verifyLoginPin", () => {
    const makePinToken = (id: number, deviceId?: string) =>
      tokenService.generateToken(
        { id, purpose: "PIN_CHALLENGE", deviceId },
        process.env.JWT_SECRET!,
        { expiresIn: "5m" },
      );

    it("pinToken ngawur → 401", async () => {
      await expect(
        authService.verifyLoginPin("bad", "482913"),
      ).rejects.toMatchObject({
        status: 401,
      });
    });

    it("PIN salah → catat FAILED PIN_INVALID", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      pinService.verify.mockRejectedValueOnce(
        Object.assign(new Error("PIN salah"), { status: 401 }),
      );

      await expect(
        authService.verifyLoginPin(makePinToken(user.id), "000000"),
      ).rejects.toMatchObject({ status: 401 });
      expect(mockCtx.prisma.loginAttempt.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ failureReason: "PIN_INVALID" }),
        }),
      );
    });

    it("PIN benar → token, device dari pinToken dipercaya", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);

      const res = await authService.verifyLoginPin(
        makePinToken(user.id, "dev-2"),
        "482913",
      );

      expect(res).toMatchObject(tokens);
      expect(deviceService.trust).toHaveBeenCalledWith(
        user.id,
        expect.objectContaining({ deviceId: "dev-2" }),
        expect.anything(),
      );
    });
  });

  describe("lupa PIN saat login (dua langkah)", () => {
    const challenge = (userId: number) =>
      tokenService.generateToken(
        { id: userId, purpose: "PIN_CHALLENGE" },
        process.env.JWT_SECRET!,
      );

    it("verifyResetPinCode: OTP RESET_PIN valid → resetToken, PIN belum berubah", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);

      const res = await authService.verifyResetPinCode(
        challenge(user.id),
        "111111",
      );

      expect(otpService.verifyOtp).toHaveBeenCalledWith(
        user.id,
        OtpPurpose.RESET_PIN,
        "111111",
      );
      expect(res.resetToken).toEqual(expect.any(String));
      expect(pinService.resetPin).not.toHaveBeenCalled();
    });

    it("verifyResetPinCode: OTP salah → tidak ada token", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash: "h" }),
      );
      otpService.verifyOtp.mockRejectedValueOnce(new Error("otp salah"));
      await expect(
        authService.verifyResetPinCode(challenge(1), "000000"),
      ).rejects.toThrow();
    });

    it("resetPin: token valid → set PIN baru, cabut semua sesi & device, login", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValue(user);
      const { resetToken } = await authService.verifyResetPinCode(
        challenge(user.id),
        "111111",
      );

      const res = await authService.resetPin(
        challenge(user.id),
        resetToken,
        "482913",
      );

      expect(pinService.resetPin).toHaveBeenCalledWith(user.id, "482913");
      expect(sessionService.revokeAll).toHaveBeenCalledWith(
        user.id,
        "PIN_RESET",
      );
      expect(deviceService.revokeAll).toHaveBeenCalledWith(user.id);
      expect(res).toMatchObject(tokens);
    });

    it("resetPin: token sampah → 401, PIN tidak berubah", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      await expect(
        authService.resetPin(challenge(user.id), "bukan-token", "482913"),
      ).rejects.toMatchObject({ status: 401 });
      expect(pinService.resetPin).not.toHaveBeenCalled();
    });

    it("resetPin: token milik user lain → 401", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      const other = tokenService.generateToken(
        { id: user.id + 1, purpose: "PIN_RESET" },
        process.env.JWT_SECRET!,
      );
      await expect(
        authService.resetPin(challenge(user.id), other, "482913"),
      ).rejects.toMatchObject({ status: 401 });
    });

    it("resetPin: token dari sesi login (punya familyId) tidak berlaku di alur login", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      const sessionToken = tokenService.generateToken(
        { id: user.id, familyId: "fam-1", purpose: "PIN_RESET" },
        process.env.JWT_SECRET!,
      );
      await expect(
        authService.resetPin(challenge(user.id), sessionToken, "482913"),
      ).rejects.toMatchObject({ status: 401 });
      expect(pinService.resetPin).not.toHaveBeenCalled();
    });

    it("resetPinForUser: token dari alur login (tanpa familyId) tidak berlaku di sesi", async () => {
      const loginToken = tokenService.generateToken(
        { id: 1, purpose: "PIN_RESET" },
        process.env.JWT_SECRET!,
      );
      await expect(
        authService.resetPinForUser(1, "fam-1", loginToken, "482913"),
      ).rejects.toMatchObject({ status: 401 });
      expect(pinService.resetPin).not.toHaveBeenCalled();
    });
  });

  describe("lupa PIN dari sesi login", () => {
    it("forgotPinForUser: kirim OTP RESET_PIN ke email", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      mockCtx.prisma.otp.findFirst.mockResolvedValueOnce(null);

      await authService.forgotPinForUser(user.id);

      expect(otpService.generateOtp).toHaveBeenCalledWith(
        user.id,
        OtpPurpose.RESET_PIN,
      );
      expect(mailService.sendEmail).toHaveBeenCalled();
    });

    it("forgotPinForUser: PIN belum aktif → 400, tidak kirim email", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash: null }),
      );
      await expect(authService.forgotPinForUser(1)).rejects.toMatchObject({
        status: 400,
      });
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });

    it("forgotPinForUser: cooldown aktif → 429", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash: "h" }),
      );
      mockCtx.prisma.otp.findFirst.mockResolvedValueOnce({ id: 1 } as any);
      await expect(authService.forgotPinForUser(1)).rejects.toMatchObject({
        status: 429,
      });
    });

    it("verifyResetPinCodeForUser: OTP valid → resetToken", async () => {
      const user = mockUser({ pinHash: "h" });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);

      const res = await authService.verifyResetPinCodeForUser(
        user.id,
        "fam-1",
        "111111",
      );

      expect(otpService.verifyOtp).toHaveBeenCalledWith(
        user.id,
        OtpPurpose.RESET_PIN,
        "111111",
      );
      expect(res.resetToken).toEqual(expect.any(String));
      expect(pinService.resetPin).not.toHaveBeenCalled();
    });

    it("verifyResetPinCodeForUser: OTP salah → tidak ada token", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ pinHash: "h" }),
      );
      otpService.verifyOtp.mockRejectedValueOnce(new Error("otp salah"));
      await expect(
        authService.verifyResetPinCodeForUser(1, "fam-1", "000000"),
      ).rejects.toThrow();
    });

    describe("resetPinForUser", () => {
      const tokenFor = (over: object = {}) =>
        tokenService.generateToken(
          { id: 1, familyId: "fam-1", purpose: "PIN_RESET", ...over },
          process.env.JWT_SECRET!,
        );

      it("token valid: set PIN, cabut sesi lain saja", async () => {
        mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
          mockUser({ id: 1, pinHash: "h" }),
        );
        await authService.resetPinForUser(1, "fam-1", tokenFor(), "482913");
        expect(pinService.resetPin).toHaveBeenCalledWith(1, "482913");
        expect(sessionService.revokeAll).toHaveBeenCalledWith(
          1,
          "PIN_RESET",
          "fam-1",
        );
        expect(deviceService.revokeAll).not.toHaveBeenCalled();
      });

      it.each([
        ["token sampah", "bukan-token", 1, "fam-1"],
        ["token user lain", "", 2, "fam-1"],
        ["token sesi lain", "", 1, "fam-2"],
      ])("%s → 401, PIN tidak berubah", async (_n, raw, uid, fam) => {
        const token = raw || tokenFor({ id: 1, familyId: "fam-1" });
        await expect(
          authService.resetPinForUser(uid, fam, token, "482913"),
        ).rejects.toMatchObject({ status: 401 });
        expect(pinService.resetPin).not.toHaveBeenCalled();
      });

      it("token dengan purpose lain ditolak", async () => {
        const token = tokenService.generateToken(
          { id: 1, purpose: "PIN_CHALLENGE" },
          process.env.JWT_SECRET!,
        );
        await expect(
          authService.resetPinForUser(1, undefined, token, "482913"),
        ).rejects.toMatchObject({ status: 401 });
      });
    });
  });

  describe("completeRegistration", () => {
    const regToken = () =>
      tokenService.generateToken(
        { email: "n@x.com", purpose: OtpPurpose.REGISTER },
        process.env.JWT_SECRET!,
      );
    const pw = { password: "rahasia123", passwordConfirmation: "rahasia123" };

    it("akun baru → upsert dengan passwordHash, provider LOCAL, token", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(null);
      const created = mockUser({ email: "n@x.com" });
      mockCtx.prisma.user.upsert.mockResolvedValueOnce(created);
      mockCtx.prisma.userAuthProvider.upsert.mockResolvedValueOnce({} as any);

      const res = await authService.completeRegistration({
        registrationToken: regToken(),
        fullName: "Nana Baru",
        ...pw,
      });

      const args = mockCtx.prisma.user.upsert.mock.calls[0][0] as any;
      expect(args.create).toEqual({
        email: "n@x.com",
        fullName: "Nana Baru",
        displayName: "Nana",
        passwordHash: expect.any(String),
        locale: "id",
      });
      expect(args.create).not.toHaveProperty("password");
      expect(await argon2.verify(args.create.passwordHash, "rahasia123")).toBe(
        true,
      );
      expect(res).not.toHaveProperty("passwordHash");
      expect(res).toMatchObject(tokens);
    });

    it("dengan nomor WhatsApp → disimpan di users.phone (create dan update)", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(null);
      mockCtx.prisma.user.upsert.mockResolvedValueOnce(
        mockUser({ email: "n@x.com" }),
      );
      mockCtx.prisma.userAuthProvider.upsert.mockResolvedValueOnce({} as any);

      await authService.completeRegistration({
        registrationToken: regToken(),
        fullName: "Nana Baru",
        phone: "+6281234567890",
        ...pw,
      });

      const args = mockCtx.prisma.user.upsert.mock.calls[0][0] as any;
      expect(args.create.phone).toBe("+6281234567890");
      expect(args.update.phone).toBe("+6281234567890");
    });

    it("akun soft-deleted → diaktifkan kembali, PIN lama dibersihkan, device dicabut", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(
        mockUser({ email: "n@x.com", deletedAt: new Date(), pinHash: "old" }),
      );
      mockCtx.prisma.user.upsert.mockResolvedValueOnce(
        mockUser({ email: "n@x.com" }),
      );
      mockCtx.prisma.userAuthProvider.upsert.mockResolvedValueOnce({} as any);

      await authService.completeRegistration({
        registrationToken: regToken(),
        fullName: "N",
        ...pw,
      });

      const args = mockCtx.prisma.user.upsert.mock.calls[0][0] as any;
      expect(args.update).toMatchObject({
        deletedAt: null,
        status: UserStatus.ACTIVE,
        pinHash: null,
      });
      expect(deviceService.revokeAll).toHaveBeenCalled();
    });

    it("SUSPENDED → 403", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(
        mockUser({ email: "n@x.com", status: UserStatus.SUSPENDED }),
      );
      await expect(
        authService.completeRegistration({
          registrationToken: regToken(),
          fullName: "N",
          ...pw,
        }),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("password dan konfirmasi beda → 400, tidak ada User dibuat", async () => {
      await expect(
        authService.completeRegistration({
          registrationToken: regToken(),
          fullName: "N",
          password: "rahasia123",
          passwordConfirmation: "beda12345",
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(mockCtx.prisma.user.upsert).not.toHaveBeenCalled();
    });
  });

  describe("passwordOption", () => {
    it("akun aktif ber-password → available true, query memfilter status dan password", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(mockUser());
      const res = await authService.passwordOption("a@x.com");
      expect(res).toEqual({ available: true });
      expect(mockCtx.prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            email: "a@x.com",
            deletedAt: null,
            status: UserStatus.ACTIVE,
            passwordHash: { not: null },
          }),
        }),
      );
    });

    it("tidak ada akun yang cocok → available false, tanpa mengirim email", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(null);
      expect(await authService.passwordOption("z@x.com")).toEqual({
        available: false,
      });
      expect(mailService.sendEmail).not.toHaveBeenCalled();
      expect(otpService.generateOtpForEmail).not.toHaveBeenCalled();
    });
  });

  describe("loginWithPassword", () => {
    const meta = { ipAddress: "1.1.1.1" };

    it("password benar → token, hash tidak ikut keluar", async () => {
      const user = mockUser({ passwordHash: await argon2.hash("rahasia123") });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);

      const res = await authService.loginWithPassword(
        { email: user.email, password: "rahasia123" },
        meta,
      );

      expect(res).toMatchObject({ pinRequired: false, ...tokens });
      expect(res).not.toHaveProperty("passwordHash");
    });

    it("password salah → 401 PASSWORD_INVALID", async () => {
      const user = mockUser({ passwordHash: await argon2.hash("rahasia123") });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);

      await expect(
        authService.loginWithPassword(
          { email: user.email, password: "salah-salah" },
          meta,
        ),
      ).rejects.toMatchObject({ status: 401 });
      expect(mockCtx.prisma.loginAttempt.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ failureReason: "PASSWORD_INVALID" }),
        }),
      );
    });

    it("akun tanpa password (Google) dan email tak dikenal → 401 sama", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(
        mockUser({ passwordHash: null }),
      );
      await expect(
        authService.loginWithPassword({
          email: "a@x.com",
          password: "x12345678",
        }),
      ).rejects.toMatchObject({ status: 401 });

      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(
        authService.loginWithPassword({
          email: "z@x.com",
          password: "x12345678",
        }),
      ).rejects.toMatchObject({ status: 401 });
    });

    it("akun SUSPENDED dengan password benar → 403", async () => {
      const user = mockUser({
        status: UserStatus.SUSPENDED,
        passwordHash: await argon2.hash("rahasia123"),
      });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      await expect(
        authService.loginWithPassword(
          { email: user.email, password: "rahasia123" },
          meta,
        ),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("dengan PIN aktif → tantangan PIN, bukan token", async () => {
      pinService.isRequired.mockReturnValueOnce(true);
      const user = mockUser({
        pinHash: "h",
        passwordHash: await argon2.hash("rahasia123"),
      });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user);
      const res = await authService.loginWithPassword(
        { email: user.email, password: "rahasia123" },
        meta,
      );
      expect(res.pinRequired).toBe(true);
    });

    it("5 gagal (OTP atau password) → 429 di kedua jalur, tanpa cek kredensial", async () => {
      const now = Date.now();
      mockCtx.prisma.loginAttempt.findMany.mockResolvedValue(
        Array.from({ length: 5 }, (_, i) => ({
          attemptedAt: new Date(now - (5 - i) * 1000),
        })) as any,
      );

      await expect(
        authService.loginWithPassword(
          { email: "a@x.com", password: "x12345678" },
          meta,
        ),
      ).rejects.toMatchObject({ status: 429 });
      await expect(
        authService.verifyLoginOtp({ email: "a@x.com", code: "123456" }, meta),
      ).rejects.toMatchObject({ status: 429 });
      expect(mockCtx.prisma.user.findFirst).not.toHaveBeenCalled();
      expect(otpService.verifyOtpForEmail).not.toHaveBeenCalled();
    });
  });

  describe("loginWithProvider (Google)", () => {
    it("tanpa PIN → token", async () => {
      const res = await authService.loginWithProvider(mockUser());
      expect(res).toMatchObject({ pinRequired: false, ...tokens });
    });

    it("dengan PIN → tantangan PIN (device dianggap tidak dipercaya)", async () => {
      pinService.isRequired.mockReturnValueOnce(true);
      const res = await authService.loginWithProvider(
        mockUser({ pinHash: "h" }),
      );
      expect(res.pinRequired).toBe(true);
      expect(pinService.isRequired).toHaveBeenCalledWith(
        expect.anything(),
        false,
      );
    });

    it("SUSPENDED → 403", async () => {
      await expect(
        authService.loginWithProvider(
          mockUser({ status: UserStatus.SUSPENDED }),
        ),
      ).rejects.toMatchObject({ status: 403 });
    });
  });
});
