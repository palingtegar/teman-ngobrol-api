import { PrismaPg } from "@prisma/adapter-pg";
import { singleton } from "tsyringe";
import { PrismaClient } from "../../generated/prisma/client";

// Satu instance (satu pool koneksi, satu listener SIGINT) untuk seluruh aplikasi.
// Tanpa @singleton(), tsyringe membuat PrismaService baru untuk setiap service
// yang di-resolve, sehingga jumlah koneksi ke PostgreSQL berlipat.
@singleton()
export class PrismaService extends PrismaClient {
  constructor() {
    super({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    });

    process.on("SIGINT", async () => {
      await this.$disconnect();
      process.exit(0);
    });
  }
}
