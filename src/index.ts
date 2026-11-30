import "dotenv/config";
import "reflect-metadata";
import App from "./app";
import prisma from "./prisma";
import { container } from "tsyringe";
import { CheckoutService } from "./modules/billing/checkout.service";
import logger from "./utils/logger";
import { startSessionCleanup } from "./utils/session-cleanup";

const main = () => {
  startSessionCleanup(prisma);

  // Order PENDING yang lewat batas bayar menjadi EXPIRED dan kuota voucher kembali.
  setInterval(() => {
    container
      .resolve(CheckoutService)
      .expireDue()
      .catch((err) => logger.error({ err }, "Order expiry sweep failed"));
  }, 60_000).unref();

  const app = new App();
  const server = app.start();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutdown signal received — closing server");

    server.close(async () => {
      try {
        await prisma.$disconnect();
        logger.info("Prisma disconnected — shutdown complete");
        process.exit(0);
      } catch (err) {
        logger.error({ err }, "Error during Prisma disconnect");
        process.exit(1);
      }
    });

    // Force exit jika server tidak menutup dalam 10 detik
    setTimeout(() => {
      logger.error("Forced shutdown: server did not close in time");
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

main();
