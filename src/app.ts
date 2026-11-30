import cookieParser from "cookie-parser";
import cors from "cors";
import { t } from "./i18n";
import { localeMiddleware } from "./i18n/locale.middleware";
import crypto from "crypto";
import express, { json } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import {
  isBrowserNavigation,
  rootHandler,
  sendDecoyPage,
} from "./middleware/decoy.middleware";
import "reflect-metadata";
import { env } from "./config";
import { errorMiddleware } from "./middleware/error.middleware";
import healthRouter from "./modules/health/health.router";
import v1Router from "./routes/v1";
import v2Router from "./routes/v2";
import { swaggerSpec } from "./swagger";
import logger from "./utils/logger";

// Production: 200 request / 15 menit per IP. Di luar production (dev lokal) dashboard
// admin memanggil puluhan endpoint per halaman, jadi batasnya dilonggarkan.
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === "production" ? 200 : 5000,
  standardHeaders: true,
  legacyHeaders: false,
  skipFailedRequests: false,
  skip: (req) => req.path === "/health" || process.env.NODE_ENV === "test",
  message: () => ({
    code: "errors.tooManyRequests",
    message: t("errors.tooManyRequests"),
  }),
});

export default class App {
  public app;

  constructor() {
    this.app = express();
    this.configure();
    this.routes();
    this.handleError();
  }

  private configure(): void {
    this.app.use(
      helmet({
        hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
        frameguard: { action: "deny" },
        noSniff: true,
      }),
    );

    const allowedOrigins = (env().FRONTEND_URL ?? "http://localhost:3004")
      .split(",")
      .map((o) => o.trim());

    this.app.use(
      cors({
        origin: allowedOrigins,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        allowedHeaders: ["Content-Type", "Authorization", "Accept-Language"],
        maxAge: 86400,
      }),
    );

    this.app.set("trust proxy", 1);
    // Paling awal: semua middleware setelahnya (termasuk rate limiter dan error
    // handler) berjalan di dalam konteks locale request.
    this.app.use(localeMiddleware);
    this.app.use(globalLimiter);
    this.app.use(cookieParser());
    this.app.use(json());

    // HTTP request logger — skip health check agar tidak flood log
    this.app.use(
      pinoHttp({
        logger,
        genReqId: (req) =>
          (req.headers["x-request-id"] as string) ?? crypto.randomUUID(),
        customLogLevel: (_req, res) => {
          if (res.statusCode >= 500) return "error";
          if (res.statusCode >= 400) return "warn";
          return "info";
        },
        autoLogging: {
          ignore: (req) => req.url === "/health",
        },
      }),
    );
  }

  private routes(): void {
    this.app.get("/", rootHandler, (_, res) => {
      res.send("Welcome");
    });

    // Health check — di luar versioning, tidak butuh auth
    this.app.use("/health", healthRouter);

    // Swagger/OpenAPI documentation
    this.app.use("/api/docs", swaggerUi.serve);
    this.app.get("/api/docs", (req, res, next) => {
      swaggerUi.setup(swaggerSpec)(req, res, next);
    });
    this.app.route("/api/docs.json").get((_req, res) => {
      res.json(swaggerSpec as Record<string, unknown>);
    });

    this.app.use("/api/v1", v1Router);
    this.app.use("/api/v2", v2Router);

    // Route tidak dikenal: JSON berkode seperti error lain, bukan halaman HTML
    // bawaan Express, supaya client tetap mendapat pesan dalam bahasanya.
    this.app.use((req, res) => {
      if (isBrowserNavigation(req)) return sendDecoyPage(req, res);
      res.status(404).send({
        code: "errors.routeNotFound",
        message: t("errors.routeNotFound"),
      });
    });
  }

  private handleError(): void {
    this.app.use(errorMiddleware);
  }

  public start(): import("http").Server {
    return this.app.listen(env().PORT, () => {
      logger.info(`  ➜  [API] Local:   http://localhost:${env().PORT}`);
    });
  }
}
