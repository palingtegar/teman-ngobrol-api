import "reflect-metadata";
import { Context, createMockContext, MockContext } from "../../../test/context";
import { mockUser } from "../../../test/fixtures/user.fixture";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

describe("SessionService", () => {
  let mockCtx: MockContext;
  let ctx: Context;
  let tokenService: TokenService;
  let mailService: any;
  let sessionService: SessionService;

  beforeEach(() => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    tokenService = new TokenService();
    mailService = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    sessionService = new SessionService(
      ctx.prisma as any,
      tokenService,
      mailService,
    );
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? "test";
  });

  afterEach(() => jest.restoreAllMocks());

  describe("issueAuthTokens — limit sesi", () => {
    it("mencabut family tertua saat sudah 5 sesi aktif", async () => {
      mockCtx.prisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb(mockCtx.prisma),
      );
      mockCtx.prisma.session.findMany.mockResolvedValueOnce(
        Array.from({ length: 5 }, (_, i) => ({ familyId: `fam-${i}` })) as any,
      );
      mockCtx.prisma.session.updateMany.mockResolvedValueOnce({ count: 1 });
      mockCtx.prisma.session.create.mockResolvedValueOnce({} as any);

      const tokens = await sessionService.issueAuthTokens(mockUser());

      expect(tokens.accessToken).toEqual(expect.any(String));
      expect(mockCtx.prisma.session.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ familyId: "fam-0" }),
          data: { isRevoked: true, revokedReason: "SESSION_LIMIT_EXCEEDED" },
        }),
      );
    });
  });

  describe("refreshToken — reuse detection", () => {
    const familyId = "fam-1";
    const revokedSession = (reason: string) =>
      ({
        id: 1,
        userId: 1,
        familyId,
        familyCreatedAt: new Date(),
        isRevoked: true,
        revokedReason: reason,
        expiresAt: new Date(Date.now() + 100_000),
      }) as any;

    beforeEach(() => {
      jest.spyOn(tokenService, "hashToken").mockReturnValue("hashed");
    });

    it("token LOGOUT → 401 tanpa revoke family & tanpa alert", async () => {
      mockCtx.prisma.session.findFirst.mockResolvedValueOnce(
        revokedSession("LOGOUT"),
      );

      await expect(sessionService.refreshToken("old")).rejects.toMatchObject({
        status: 401,
      });
      expect(mockCtx.prisma.session.updateMany).not.toHaveBeenCalled();
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });

    it("409 saat ada sesi baru dalam jendela race", async () => {
      mockCtx.prisma.session.findFirst
        .mockResolvedValueOnce(revokedSession("ROTATED"))
        .mockResolvedValueOnce({ id: 2 } as any);

      await expect(sessionService.refreshToken("old")).rejects.toMatchObject({
        status: 409,
      });
    });

    it("reuse pertama → revoke family + satu alert", async () => {
      const user = mockUser();
      mockCtx.prisma.session.findFirst
        .mockResolvedValueOnce(revokedSession("ROTATED"))
        .mockResolvedValueOnce(null);
      mockCtx.prisma.session.updateMany.mockResolvedValueOnce({ count: 2 });
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(user);

      await expect(sessionService.refreshToken("old")).rejects.toMatchObject({
        status: 401,
      });
      expect(mockCtx.prisma.session.updateMany).toHaveBeenCalledWith({
        where: { familyId, isRevoked: false },
        data: { isRevoked: true, revokedReason: "REUSE_DETECTED" },
      });
      expect(mailService.sendEmail).toHaveBeenCalledTimes(1);
      expect(mailService.sendEmail.mock.calls[0][2]).toBe("security-alert");
    });

    it("family sudah direvoke → tidak ada alert kedua", async () => {
      mockCtx.prisma.session.findFirst
        .mockResolvedValueOnce(revokedSession("ROTATED"))
        .mockResolvedValueOnce(null);
      mockCtx.prisma.session.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(sessionService.refreshToken("old")).rejects.toMatchObject({
        status: 401,
      });
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });
  });

  describe("revokeSession", () => {
    it("400 kalau mencabut family sesi saat ini", async () => {
      mockCtx.prisma.session.findFirst.mockResolvedValueOnce({
        id: 1,
        familyId: "me",
      } as any);
      await expect(
        sessionService.revokeSession(1, 1, "me"),
      ).rejects.toMatchObject({
        status: 400,
      });
    });
  });

  describe("logout", () => {
    it("401 kalau sesi tidak ada", async () => {
      jest.spyOn(tokenService, "hashToken").mockReturnValue("h");
      mockCtx.prisma.session.findFirst.mockResolvedValueOnce(null);
      await expect(sessionService.logout("x")).rejects.toMatchObject({
        status: 401,
      });
    });
  });
});
