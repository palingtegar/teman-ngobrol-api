import { injectable } from "tsyringe";
import { t } from "../../i18n";
import { ApiError } from "../../utils/api-error";
import { PrismaService } from "../prisma/prisma.service";
import { AuthMeta } from "./session.service";

export interface DeviceInfo {
  deviceId?: string;
  deviceLabel?: string;
}

// Device yang sudah pernah lolos login penuh. Identitasnya `deviceId` yang
// dibuat client (UUID di secure storage / localStorage). Tanpa deviceId,
// setiap login dianggap dari device yang belum dipercaya.
@injectable()
export class DeviceService {
  constructor(private readonly prisma: PrismaService) {}

  isTrusted = async (userId: number, deviceId?: string): Promise<boolean> => {
    if (!deviceId) return false;
    const device = await this.prisma.trustedDevice.findUnique({
      where: { userId_deviceId: { userId, deviceId } },
      select: { revokedAt: true },
    });
    return !!device && device.revokedAt === null;
  };

  hasAny = async (userId: number): Promise<boolean> => {
    const count = await this.prisma.trustedDevice.count({
      where: { userId, revokedAt: null },
    });
    return count > 0;
  };

  // Catat / segarkan kepercayaan device setelah login penuh berhasil
  trust = async (userId: number, device: DeviceInfo, meta: AuthMeta) => {
    if (!device.deviceId) return;
    await this.prisma.trustedDevice.upsert({
      where: { userId_deviceId: { userId, deviceId: device.deviceId } },
      create: {
        userId,
        deviceId: device.deviceId,
        deviceLabel: device.deviceLabel,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
      update: {
        lastUsedAt: new Date(),
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        revokedAt: null,
        ...(device.deviceLabel ? { deviceLabel: device.deviceLabel } : {}),
      },
    });
  };

  list = async (userId: number, currentDeviceId?: string) => {
    const devices = await this.prisma.trustedDevice.findMany({
      where: { userId, revokedAt: null },
      orderBy: { lastUsedAt: "desc" },
      select: {
        id: true,
        deviceId: true,
        deviceLabel: true,
        userAgent: true,
        ipAddress: true,
        lastUsedAt: true,
        createdAt: true,
      },
    });
    return devices.map((d) => ({
      ...d,
      isCurrent: !!currentDeviceId && d.deviceId === currentDeviceId,
    }));
  };

  revoke = async (userId: number, id: number) => {
    const device = await this.prisma.trustedDevice.findFirst({
      where: { id, userId, revokedAt: null },
    });
    if (!device) throw new ApiError("auth.device.notFound", 404);

    await this.prisma.trustedDevice.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    return { message: t("auth.device.revoked") };
  };

  revokeAll = async (userId: number) => {
    await this.prisma.trustedDevice.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  };
}
