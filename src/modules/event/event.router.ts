import { Router } from "express";
import { autoInjectable } from "tsyringe";
import { env } from "../../config";
import { Role } from "../../generated/prisma/client";
import { JwtMiddleware } from "../../middleware/jwt.middleware";
import { requireRole } from "../../middleware/role.middleware";
import { validateIdParam } from "../../middleware/validate-id-param.middleware";
import { validateQuery } from "../../middleware/validate-query.middleware";
import { validateBody } from "../../middleware/validation.middleware";
import { CreateEventDTO } from "./dto/create-event.dto";
import { GetEventCalendarDTO } from "./dto/get-event-calendar.dto";
import { GetAdminEventsDTO, GetEventsDTO } from "./dto/get-events.dto";
import { GetMyTicketsDTO } from "./dto/get-my-tickets.dto";
import { RegisterEventDTO } from "./dto/register-event.dto";
import { UpdateEventDTO } from "./dto/update-event.dto";
import { EventController } from "./event.controller";

/**
 * Katalog Event & pendaftaran tiket, dipasang di `/events`.
 * - Publik: daftar, kategori, & detail event `PUBLISHED` (tanpa `meetingUrl`).
 * - Login: daftar E-Ticket milik sendiri (`/mine/tickets`) & daftar event (`/:slug/register`).
 * - Admin/Superadmin: kelola semua event (`/admin`, `/admin/stats`, `/admin/calendar`, `/admin/:id`, POST/PATCH/DELETE).
 */
@autoInjectable()
export class EventRouter {
  private readonly router: Router = Router();

  constructor(
    private readonly eventController: EventController,
    private readonly jwtMiddleware: JwtMiddleware,
  ) {
    this.initializeRoutes();
  }

  private initializeRoutes = (): void => {
    const auth = this.jwtMiddleware.verifyToken(env().JWT_SECRET);
    const staff = requireRole(Role.ADMIN, Role.SUPERADMIN);

    // ── Publik (rute statis sebelum /:slug) ────────────────────────────────
    this.router.get(
      "/",
      validateQuery(GetEventsDTO),
      this.eventController.getEvents,
    );
    this.router.get("/stats", this.eventController.getEventStats);
    this.router.get("/featured", this.eventController.getFeaturedEvent);
    this.router.get("/categories", this.eventController.getEventCategories);

    // ── Pengguna login ─────────────────────────────────────────────────────
    this.router.get(
      "/mine/tickets",
      auth,
      validateQuery(GetMyTicketsDTO),
      this.eventController.getMyTickets,
    );
    this.router.post(
      "/:slug/register",
      auth,
      validateBody(RegisterEventDTO),
      this.eventController.registerEvent,
    );

    // ── Admin ──────────────────────────────────────────────────────────────
    this.router.get(
      "/admin",
      auth,
      staff,
      validateQuery(GetAdminEventsDTO),
      this.eventController.getAdminEvents,
    );
    this.router.get(
      "/admin/stats",
      auth,
      staff,
      this.eventController.getAdminEventStats,
    );
    this.router.get(
      "/admin/calendar",
      auth,
      staff,
      validateQuery(GetEventCalendarDTO),
      this.eventController.getAdminEventCalendar,
    );
    this.router.get(
      "/admin/:id",
      auth,
      staff,
      validateIdParam(),
      this.eventController.getAdminEvent,
    );
    this.router.post(
      "/",
      auth,
      staff,
      validateBody(CreateEventDTO),
      this.eventController.createEvent,
    );
    this.router.patch(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      validateBody(UpdateEventDTO),
      this.eventController.updateEvent,
    );
    this.router.delete(
      "/:id",
      auth,
      staff,
      validateIdParam(),
      this.eventController.deleteEvent,
    );

    // ── Detail publik (paling akhir agar tidak menangkap rute statis) ──────
    this.router.get("/:slug", this.eventController.getEvent);
  };

  getRouter(): Router {
    return this.router;
  }
}
