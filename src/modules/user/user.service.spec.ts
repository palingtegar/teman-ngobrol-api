import "reflect-metadata";
import { Role, UserStatus } from "../../generated/prisma/client";
import { Context, createMockContext, MockContext } from "../../../test/context";
import { mockUser, mockUsers } from "../../../test/fixtures/user.fixture";
import { PaginationService } from "../pagination/pagination.service";
import { UserService } from "./user.service";

describe("UserService", () => {
  let mockCtx: MockContext;
  let ctx: Context;
  let paginationService: any;
  let userService: UserService;

  const mockMeta = {
    page: 1,
    perPage: 10,
    total: 0,
    hasNext: false,
    hasPrevious: false,
  };

  beforeEach(() => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    paginationService = {
      generateMeta: jest.fn().mockReturnValue(mockMeta),
    };
    userService = new UserService(
      ctx.prisma as any,
      paginationService as PaginationService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ─── getMe ────────────────────────────────────────────────────────────────

  describe("getMe", () => {
    it("should call findFirst with deletedAt filter and return result", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user as any);

      const result = await userService.getMe(user.id);

      expect(mockCtx.prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: user.id, deletedAt: null } }),
      );
      expect(result).toEqual(user);
    });

    it("should throw 404 when user is soft-deleted", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(null);

      await expect(userService.getMe(1)).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  // ─── updateMe ─────────────────────────────────────────────────────────────

  describe("updateMe", () => {
    it("should call user.update and return result", async () => {
      const user = mockUser();
      const body = { fullName: "New Name" };
      const updated = { ...user, ...body };

      mockCtx.prisma.user.update.mockResolvedValueOnce(updated as any);

      const result = await userService.updateMe(user.id, body);

      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: user.id, deletedAt: null },
          data: { fullName: "New Name" },
        }),
      );
      expect(result).toBe(updated);
    });

    it("should derive displayName from first name when it is empty", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        displayName: null,
      } as any);
      mockCtx.prisma.user.update.mockResolvedValueOnce(user as any);

      await userService.updateMe(user.id, { fullName: "Wafa Itmamul" });

      const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
      expect(data.displayName).toBe("Wafa");
    });

    it("should keep an existing displayName and an explicit null", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        displayName: "wafa",
      } as any);
      mockCtx.prisma.user.update.mockResolvedValue(user as any);

      await userService.updateMe(user.id, { fullName: "Budi Santoso" });
      let data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
      expect(data.displayName).toBeUndefined();

      await userService.updateMe(user.id, {
        fullName: "Budi Santoso",
        displayName: null,
      });
      data = mockCtx.prisma.user.update.mock.calls[1][0].data as any;
      expect(data.displayName).toBeNull();
    });

    it("should never forward role/status/email even if present in body", async () => {
      const user = mockUser();
      mockCtx.prisma.user.update.mockResolvedValueOnce(user as any);

      await userService.updateMe(user.id, {
        fullName: "X",
        role: Role.SUPERADMIN,
        email: "evil@x.com",
      } as any);

      const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
      expect(data.role).toBeUndefined();
      expect(data.email).toBeUndefined();
    });
  });

  // ─── getUsers ─────────────────────────────────────────────────────────────

  describe("getUsers", () => {
    it("should return data and meta from findMany+count", async () => {
      const users = mockUsers(3);
      mockCtx.prisma.user.findMany.mockResolvedValueOnce(users as any);
      mockCtx.prisma.user.count.mockResolvedValueOnce(3);

      const result = await userService.getUsers({
        page: 1,
        take: 10,
        sortBy: "createdAt",
        sortOrder: "desc",
        all: false,
      } as any);

      expect(result.data).toEqual(users);
      expect(result.meta).toEqual(mockMeta);
      expect(paginationService.generateMeta).toHaveBeenCalled();
    });
  });

  // ─── getUserById ──────────────────────────────────────────────────────────

  describe("getUserById", () => {
    it("should return user when found", async () => {
      const user = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user as any);

      const result = await userService.getUserById(user.id);

      expect(result).toMatchObject({ id: user.id, hasPin: false });
      expect(result).not.toHaveProperty("pinHash");
    });

    it("should expose hasPin without leaking the hash", async () => {
      const user = {
        ...mockUser(),
        pinHash: "argon2-hash",
      };
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(user as any);

      const result = await userService.getUserById(user.id);

      expect(result).toMatchObject({ hasPin: true });
      expect(result).not.toHaveProperty("pinHash");
    });

    it("should expose hasPassword without leaking the hash", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        ...mockUser(),
        passwordHash: "argon2-hash",
      } as any);
      const withPw = await userService.getUserById(1);
      expect(withPw).toMatchObject({ hasPassword: true });
      expect(withPw).not.toHaveProperty("passwordHash");

      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        ...mockUser(),
        passwordHash: null,
      } as any);
      expect(await userService.getUserById(1)).toMatchObject({
        hasPassword: false,
      });
    });

    it("should throw 404 when user not found", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(null);

      await expect(userService.getUserById(999)).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  // ─── updateUser ───────────────────────────────────────────────────────────

  describe("updateUser", () => {
    const admin = { id: 1, role: Role.ADMIN };
    const superadmin = { id: 2, role: Role.SUPERADMIN };

    const mockTx = () =>
      mockCtx.prisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb(mockCtx.prisma),
      );

    it("should throw 400 when actor edits themselves", async () => {
      await expect(
        userService.updateUser(admin, admin.id, { role: Role.USER }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it("should throw 404 when target not found", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(
        userService.updateUser(admin, 99, { status: UserStatus.SUSPENDED }),
      ).rejects.toMatchObject({ status: 404 });
    });

    it("should forbid ADMIN from managing another ADMIN", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: 5,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
      } as any);
      await expect(
        userService.updateUser(admin, 5, { status: UserStatus.SUSPENDED }),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("should forbid ADMIN from managing a SUPERADMIN", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: 5,
        role: Role.SUPERADMIN,
        status: UserStatus.ACTIVE,
      } as any);
      await expect(
        userService.updateUser(admin, 5, { role: Role.USER }),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("should forbid ADMIN from promoting a USER to ADMIN or SUPERADMIN", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValue({
        id: 5,
        role: Role.USER,
        status: UserStatus.ACTIVE,
      } as any);
      await expect(
        userService.updateUser(admin, 5, { role: Role.ADMIN }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        userService.updateUser(admin, 5, { role: Role.SUPERADMIN }),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("should forbid SUPERADMIN from creating another SUPERADMIN", async () => {
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: 5,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
      } as any);
      await expect(
        userService.updateUser(superadmin, 5, { role: Role.SUPERADMIN }),
      ).rejects.toMatchObject({ status: 403 });
    });

    // Admin platform tidak terikat merchant: promosi ke ADMIN tidak membawa
    // merchantIds dan tidak menyentuh merchant_members.
    it("should let SUPERADMIN promote USER to ADMIN (no merchant needed) and revoke sessions", async () => {
      const target = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: target.id,
        role: Role.USER,
        status: UserStatus.ACTIVE,
      } as any);
      mockTx();
      mockCtx.prisma.user.update.mockResolvedValueOnce({
        ...target,
        role: Role.ADMIN,
      } as any);
      mockCtx.prisma.session.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await userService.updateUser(superadmin, target.id, {
        role: Role.ADMIN,
      });

      expect(result.role).toBe(Role.ADMIN);
      expect(mockCtx.prisma.session.updateMany).toHaveBeenCalledWith({
        where: { userId: target.id, isRevoked: false },
        data: { isRevoked: true, revokedReason: "ROLE_CHANGED" },
      });
    });

    it("should revoke sessions when ADMIN suspends a USER", async () => {
      const target = mockUser();
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: target.id,
        role: Role.USER,
        status: UserStatus.ACTIVE,
      } as any);
      mockTx();
      mockCtx.prisma.user.update.mockResolvedValueOnce({
        ...target,
        status: UserStatus.SUSPENDED,
      } as any);
      mockCtx.prisma.session.updateMany.mockResolvedValueOnce({ count: 2 });

      await userService.updateUser(admin, target.id, {
        status: UserStatus.SUSPENDED,
      });

      expect(mockCtx.prisma.session.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isRevoked: true, revokedReason: "STATUS_CHANGED" },
        }),
      );
    });

    it("should not revoke sessions when re-activating a USER", async () => {
      const target = mockUser({ status: UserStatus.SUSPENDED });
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: target.id,
        role: Role.USER,
        status: UserStatus.SUSPENDED,
      } as any);
      mockTx();
      mockCtx.prisma.user.update.mockResolvedValueOnce({
        ...target,
        status: UserStatus.ACTIVE,
      } as any);

      await userService.updateUser(admin, target.id, {
        status: UserStatus.ACTIVE,
      });

      expect(mockCtx.prisma.session.updateMany).not.toHaveBeenCalled();
    });
  });

  // ─── deleteUser ───────────────────────────────────────────────────────────

  describe("deleteUser", () => {
    const admin = { id: 1, role: Role.ADMIN };

    it("should throw 400 when actor deletes themselves", async () => {
      await expect(userService.deleteUser(admin, 1)).rejects.toMatchObject({
        status: 400,
      });
    });

    it("should throw 404 when target user not found", async () => {
      mockCtx.prisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb(mockCtx.prisma),
      );
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce(null);

      await expect(userService.deleteUser(admin, 999)).rejects.toMatchObject({
        status: 404,
      });
    });

    it("should forbid ADMIN from deleting a SUPERADMIN", async () => {
      mockCtx.prisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb(mockCtx.prisma),
      );
      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: 7,
        role: Role.SUPERADMIN,
      } as any);

      await expect(userService.deleteUser(admin, 7)).rejects.toMatchObject({
        status: 403,
      });
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    it("should soft delete, set INACTIVE, and revoke sessions on success", async () => {
      const target = mockUser();

      mockCtx.prisma.user.findFirst.mockResolvedValueOnce({
        id: target.id,
        role: Role.USER,
      } as any);
      mockCtx.prisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb(mockCtx.prisma),
      );
      mockCtx.prisma.user.update.mockResolvedValueOnce({} as any);
      mockCtx.prisma.session.updateMany.mockResolvedValueOnce({
        count: 0,
      } as any);

      const result = await userService.deleteUser(admin, target.id);

      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: UserStatus.INACTIVE }),
        }),
      );
      expect(mockCtx.prisma.session.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isRevoked: true, revokedReason: "ACCOUNT_DELETED" },
        }),
      );
      expect(result).toEqual({ message: "User berhasil dihapus" });
    });
  });

  // ─── getLoginHistory ──────────────────────────────────────────────────────

  describe("getLoginHistory", () => {
    it("should return data and meta from loginAttempt findMany+count", async () => {
      const attempts = [
        {
          id: 1,
          status: "SUCCESS",
          failureReason: null,
          ipAddress: "127.0.0.1",
          userAgent: "jest",
          attemptedAt: new Date(),
        },
      ];
      mockCtx.prisma.loginAttempt.findMany.mockResolvedValueOnce(
        attempts as any,
      );
      mockCtx.prisma.loginAttempt.count.mockResolvedValueOnce(1);

      const result = await userService.getLoginHistory(1, 1, 10);

      expect(result.data).toBe(attempts);
      expect(result.meta).toEqual(mockMeta);
      expect(paginationService.generateMeta).toHaveBeenCalledWith({
        page: 1,
        take: 10,
        count: 1,
      });
    });
  });
});
