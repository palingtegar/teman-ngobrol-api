import { PrismaClient } from "../generated/prisma/client";
import logger from "./logger";

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const REVOKED_RETENTION_DAYS = 30;

export function startSessionCleanup(prisma: PrismaClient): void {
  const cleanup = async () => {
    try {
      const result = await prisma.session.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: new Date() } },
            {
              isRevoked: true,
              createdAt: {
                lt: new Date(
                  Date.now() - REVOKED_RETENTION_DAYS * 24 * 60 * 60 * 1000,
                ),
              },
            },
          ],
        },
      });
      if (result.count > 0) {
        logger.info(
          { count: result.count },
          "Expired/revoked sessions cleaned up",
        );
      }
    } catch (err) {
      logger.error({ err }, "Session cleanup failed");
    }
  };

  cleanup();
  setInterval(cleanup, CLEANUP_INTERVAL_MS);
}
