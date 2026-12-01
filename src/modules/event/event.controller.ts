import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { CreateEventDTO } from "./dto/create-event.dto";
import { GetEventCalendarDTO } from "./dto/get-event-calendar.dto";
import { GetAdminEventsDTO, GetEventsDTO } from "./dto/get-events.dto";
import { GetMyTicketsDTO } from "./dto/get-my-tickets.dto";
import { RegisterEventDTO } from "./dto/register-event.dto";
import { UpdateEventDTO } from "./dto/update-event.dto";
import { EventService } from "./event.service";

@injectable()
export class EventController {
  constructor(private readonly eventService: EventService) {}

  // ── Publik ───────────────────────────────────────────────────────────────

  getEvents = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.getEvents(
      req.validatedQuery as GetEventsDTO,
    );
    res.status(200).send(result);
  });

  getEvent = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.getEvent(String(req.params.slug));
    res.status(200).send(result);
  });

  getEventStats = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.eventService.getEventStats();
    res.status(200).send(result);
  });

  getFeaturedEvent = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.eventService.getFeaturedEvent();
    res.status(200).send(result);
  });

  getEventCategories = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.eventService.getEventCategories();
    res.status(200).send(result);
  });

  // ── Pengguna login ───────────────────────────────────────────────────────

  getMyTickets = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.eventService.getMyTickets(
      userId,
      req.validatedQuery as GetMyTicketsDTO,
    );
    res.status(200).send(result);
  });

  registerEvent = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.eventService.registerEvent(
      userId,
      String(req.params.slug),
      req.body as RegisterEventDTO,
    );
    res.status(201).send(result);
  });

  // ── Admin ────────────────────────────────────────────────────────────────

  getAdminEvents = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.getAdminEvents(
      req.validatedQuery as GetAdminEventsDTO,
    );
    res.status(200).send(result);
  });

  getAdminEventStats = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.eventService.getAdminEventStats();
    res.status(200).send(result);
  });

  getAdminEventCalendar = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.getAdminEventCalendar(
      req.validatedQuery as GetEventCalendarDTO,
    );
    res.status(200).send(result);
  });

  getAdminEvent = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.getAdminEvent(Number(req.params.id));
    res.status(200).send(result);
  });

  createEvent = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.eventService.createEvent(
      userId,
      req.body as CreateEventDTO,
    );
    res.status(201).send(result);
  });

  updateEvent = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.updateEvent(
      Number(req.params.id),
      req.body as UpdateEventDTO,
    );
    res.status(200).send(result);
  });

  deleteEvent = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.eventService.deleteEvent(Number(req.params.id));
    res.status(200).send(result);
  });
}
