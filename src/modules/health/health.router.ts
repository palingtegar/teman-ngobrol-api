import { Request, Response, Router } from "express";
import { container } from "tsyringe";
import { PrismaService } from "../prisma/prisma.service";

const healthRouter = Router();

/**
 * @openapi
 * /health:
 *   get:
 *     tags: [Health]
 *     summary: Check API health status
 *     description: Returns the current health status of the API including database connectivity
 *     responses:
 *       200:
 *         description: API is healthy
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 *                 timestamp:
 *                   type: string
 *                   format: date-time
 *                 uptime:
 *                   type: integer
 *                 db:
 *                   type: string
 *                   example: ok
 *                 latencyMs:
 *                   type: integer
 *       503:
 *         description: Database unavailable
 */
healthRouter.get("/", async (_req: Request, res: Response) => {
  const start = Date.now();

  try {
    const prisma = container.resolve(PrismaService);
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      db: "ok",
      latencyMs: Date.now() - start,
    });
  } catch {
    res.status(503).json({
      status: "error",
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      db: "unreachable",
      latencyMs: Date.now() - start,
    });
  }
});

export default healthRouter;
