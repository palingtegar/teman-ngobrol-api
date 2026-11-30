import "reflect-metadata";
import argon2 from "argon2";
import { Context, createMockContext, MockContext } from "../../../test/context";
import { mockUser } from "../../../test/fixtures/user.fixture";
import { PasswordService } from "./password.service";

describe("PasswordService", () => {
  let mockCtx: MockContext;
  let ctx: Context;
  let mailService: any;
  let service: PasswordService;
  let currentHash: string;

  beforeAll(async () => {
    currentHash = await argon2.hash("password-lama");
  });

  beforeEach(() => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    mailService = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    service = new PasswordService(ctx.prisma as any, mailService);
  });

  const body = (over: object = {}) => ({
    password: "password-baru",
    passwordConfirmation: "password-baru",
    ...over,
  });

  it("akun tanpa password: boleh membuat tanpa password saat ini", async () => {
    mockCtx.prisma.user.findFirst.mockResolvedValue(
      mockUser({ passwordHash: null }),
    );
    await service.setPassword(1, body());
    const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
    expect(await argon2.verify(data.passwordHash, "password-baru")).toBe(true);
  });

  it("akun dengan password: wajib currentPassword", async () => {
    mockCtx.prisma.user.findFirst.mockResolvedValue(
      mockUser({ passwordHash: currentHash }),
    );
    await expect(service.setPassword(1, body())).rejects.toMatchObject({
      status: 400,
    });
    expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
  });

  it("currentPassword salah → 401", async () => {
    mockCtx.prisma.user.findFirst.mockResolvedValue(
      mockUser({ passwordHash: currentHash }),
    );
    await expect(
      service.setPassword(1, body({ currentPassword: "salah-semua" })),
    ).rejects.toMatchObject({ status: 401 });
    expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
  });

  it("konfirmasi tidak sama → 400", async () => {
    mockCtx.prisma.user.findFirst.mockResolvedValue(
      mockUser({ passwordHash: currentHash }),
    );
    await expect(
      service.setPassword(
        1,
        body({
          currentPassword: "password-lama",
          passwordConfirmation: "beda-sendiri",
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("password baru sama dengan yang lama → 400", async () => {
    mockCtx.prisma.user.findFirst.mockResolvedValue(
      mockUser({ passwordHash: currentHash }),
    );
    await expect(
      service.setPassword(
        1,
        body({
          currentPassword: "password-lama",
          password: "password-lama",
          passwordConfirmation: "password-lama",
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("ganti password benar → tersimpan", async () => {
    mockCtx.prisma.user.findFirst.mockResolvedValue(
      mockUser({ passwordHash: currentHash }),
    );
    await service.setPassword(1, body({ currentPassword: "password-lama" }));
    const data = mockCtx.prisma.user.update.mock.calls[0][0].data as any;
    expect(await argon2.verify(data.passwordHash, "password-baru")).toBe(true);
  });
});
