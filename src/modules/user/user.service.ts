import { Prisma, Role, UserStatus } from "../../generated/prisma/client";
import { t } from "../../i18n";
import { injectable } from "tsyringe";
import { ApiError } from "../../utils/api-error";
import { getFirstName } from "../../utils/display-name";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import { prismaExclude } from "../prisma/utils";
import { GetUsersDTO } from "./dto/get-users.dto";
import { UpdateProfileDTO } from "./dto/update-profile.dto";
import { UpdateUserAdminDTO } from "./dto/update-user-admin.dto";

// Kolom yang tidak boleh keluar lewat API mana pun
const USER_HIDDEN_FIELDS: (
  | "pinHash"
  | "pinFailedAttempts"
  | "pinLockedUntil"
  | "passwordHash"
)[] = ["pinHash", "pinFailedAttempts", "pinLockedUntil", "passwordHash"];

export interface Actor {
  id: number;
  role: Role;
}

const ROLE_RANK: Record<Role, number> = {
  [Role.USER]: 0,
  [Role.MENTOR]: 1,
  [Role.ADMIN]: 2,
  [Role.SUPERADMIN]: 3,
};

@injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  getMe = async (userId: number) => {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: prismaExclude("User", USER_HIDDEN_FIELDS),
    });
    if (!user) throw new ApiError("user.notFound", 404);
    return user;
  };

  updateMe = async (userId: number, body: UpdateProfileDTO) => {
    // Pick eksplisit — defense in depth di atas whitelist validateBody,
    // supaya kolom sensitif (role/status/email/pinHash) tidak pernah lewat sini.
    const { fullName, phone, locale } = body;
    let { displayName } = body;

    // Nama tampilan kosong + nama lengkap baru diisi: turunkan dari nama
    // pertamanya (sama seperti saat daftar). Nama tampilan yang dikirim
    // eksplisit (termasuk null untuk mengosongkan) tidak ditimpa.
    if (displayName === undefined && fullName) {
      const current = await this.prisma.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { displayName: true },
      });
      if (current && !current.displayName) {
        displayName = getFirstName(fullName);
      }
    }

    return this.prisma.user.update({
      where: { id: userId, deletedAt: null },
      data: { fullName, displayName, phone, locale },
      select: prismaExclude("User", USER_HIDDEN_FIELDS),
    });
  };

  // Admin: list semua user dengan filter + pagination
  getUsers = async (dto: GetUsersDTO) => {
    const { page, take, sortBy, sortOrder, all, search, role, status } = dto;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(role && { role }),
      ...(status && { status }),
      ...(search && {
        OR: [
          { email: { contains: search, mode: "insensitive" } },
          { fullName: { contains: search, mode: "insensitive" } },
          { displayName: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const paginationArgs: Prisma.UserFindManyArgs = all
      ? {}
      : { skip: (page - 1) * take, take };

    const [users, count] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { [sortBy]: sortOrder },
        ...paginationArgs,
        select: prismaExclude("User", USER_HIDDEN_FIELDS),
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: users,
      meta: this.paginationService.generateMeta({
        page,
        take: all ? count : take,
        count,
      }),
    };
  };

  // Aturan hierarki:
  // - Aktor hanya boleh mengelola user dengan rank di bawahnya
  //   (ADMIN → USER saja; SUPERADMIN → ADMIN & USER).
  // - Aktor tidak boleh memberi role yang setara/lebih tinggi dari dirinya
  //   (ADMIN tidak bisa membuat ADMIN/SUPERADMIN baru).
  private assertCanManage = (actor: Actor, targetRole: Role) => {
    if (ROLE_RANK[targetRole] >= ROLE_RANK[actor.role]) {
      throw new ApiError("user.cannotManageRole", 403);
    }
  };

  private assertCanAssignRole = (actor: Actor, newRole: Role) => {
    if (ROLE_RANK[newRole] >= ROLE_RANK[actor.role]) {
      throw new ApiError("user.cannotAssignRole", 403);
    }
  };

  // Admin: update role / status user lain
  updateUser = async (
    actor: Actor,
    targetId: number,
    body: UpdateUserAdminDTO,
  ) => {
    if (actor.id === targetId) {
      throw new ApiError("user.cannotChangeSelf", 400);
    }

    const target = await this.prisma.user.findFirst({
      where: { id: targetId, deletedAt: null },
      select: { id: true, role: true, status: true },
    });
    if (!target) throw new ApiError("user.notFound", 404);

    this.assertCanManage(actor, target.role);

    const { role, status } = body;
    if (role !== undefined) this.assertCanAssignRole(actor, role);
    const roleChanged = role !== undefined && role !== target.role;
    const deactivated =
      status !== undefined &&
      status !== UserStatus.ACTIVE &&
      status !== target.status;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: targetId },
        data: { role, status },
        select: prismaExclude("User", USER_HIDDEN_FIELDS),
      });

      // Role di-embed di JWT dan status dicek saat refresh — cabut semua sesi
      // agar perubahan berlaku paling lambat saat access token (1 jam) habis.
      if (roleChanged || deactivated) {
        await tx.session.updateMany({
          where: { userId: targetId, isRevoked: false },
          data: {
            isRevoked: true,
            revokedReason: roleChanged ? "ROLE_CHANGED" : "STATUS_CHANGED",
          },
        });
      }

      return updated;
    });
  };

  // Admin: agregat count untuk statistik dashboard
  getUserStats = async () => {
    const base = { deletedAt: null };
    const [total, active, inactive, suspended, admins] = await Promise.all([
      this.prisma.user.count({ where: base }),
      this.prisma.user.count({ where: { ...base, status: UserStatus.ACTIVE } }),
      this.prisma.user.count({
        where: { ...base, status: UserStatus.INACTIVE },
      }),
      this.prisma.user.count({
        where: { ...base, status: UserStatus.SUSPENDED },
      }),
      this.prisma.user.count({
        where: { ...base, role: { in: [Role.ADMIN, Role.SUPERADMIN] } },
      }),
    ]);
    return { total, active, inactive, suspended, admins };
  };

  // Admin: get detail satu user
  getUserById = async (userId: number) => {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        ...prismaExclude("User", USER_HIDDEN_FIELDS),
        // Hash tidak pernah keluar: hanya dipakai menurunkan hasPin dan
        // hasPassword di bawah.
        pinHash: true,
        passwordHash: true,
        pinLockedUntil: true,
        authProviders: { select: { provider: true, createdAt: true } },
        trustedDevices: {
          where: { revokedAt: null },
          select: { id: true, deviceLabel: true, lastUsedAt: true },
          orderBy: { lastUsedAt: "desc" },
          take: 5,
        },
        sessions: {
          where: { isRevoked: false, expiresAt: { gt: new Date() } },
          select: {
            id: true,
            familyId: true,
            userAgent: true,
            ipAddress: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });

    if (!user) throw new ApiError("user.notFound", 404);
    const { pinHash, passwordHash, pinLockedUntil, ...rest } = user;
    const locked = !!pinLockedUntil && pinLockedUntil > new Date();
    return {
      ...rest,
      hasPassword: !!passwordHash,
      hasPin: !!pinHash,
      pinLockedUntil: locked ? pinLockedUntil : null,
    };
  };

  getLoginHistory = async (userId: number, page: number, take: number) => {
    const where = { userId };

    const [data, count] = await Promise.all([
      this.prisma.loginAttempt.findMany({
        where,
        orderBy: { attemptedAt: "desc" },
        skip: (page - 1) * take,
        take,
        select: {
          id: true,
          status: true,
          failureReason: true,
          ipAddress: true,
          userAgent: true,
          attemptedAt: true,
        },
      }),
      this.prisma.loginAttempt.count({ where }),
    ]);

    return {
      data,
      meta: this.paginationService.generateMeta({ page, take, count }),
    };
  };

  // Admin: riwayat login user lain — pastikan user ada dulu
  getUserLoginHistory = async (
    targetId: number,
    page: number,
    take: number,
  ) => {
    const exists = await this.prisma.user.findFirst({
      where: { id: targetId, deletedAt: null },
      select: { id: true },
    });
    if (!exists) throw new ApiError("user.notFound", 404);
    return this.getLoginHistory(targetId, page, take);
  };

  // Admin: soft delete user
  deleteUser = async (actor: Actor, targetId: number) => {
    if (actor.id === targetId) {
      throw new ApiError("user.cannotDeleteSelf", 400);
    }

    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: { id: targetId, deletedAt: null },
        select: { id: true, role: true },
      });
      if (!user) throw new ApiError("user.notFound", 404);

      this.assertCanManage(actor, user.role);

      // status INACTIVE sebagai lapisan kedua: kalau ada query yang lupa
      // filter deletedAt, cek status di login/refresh tetap menolak.
      await tx.user.update({
        where: { id: targetId },
        data: { deletedAt: new Date(), status: UserStatus.INACTIVE },
      });
      await tx.session.updateMany({
        where: { userId: targetId, isRevoked: false },
        data: { isRevoked: true, revokedReason: "ACCOUNT_DELETED" },
      });
    });

    return { message: t("user.deleted") };
  };
}
