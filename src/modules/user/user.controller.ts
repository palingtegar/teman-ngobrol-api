import { Request, Response } from "express";
import { injectable } from "tsyringe";
import { asyncHandler } from "../../utils/async-handler";
import { requireAuthUser } from "../../utils/auth-request";
import { GetUsersDTO } from "./dto/get-users.dto";
import { LoginHistoryQueryDTO } from "./dto/login-history.dto";
import { UpdateProfileDTO } from "./dto/update-profile.dto";
import { UpdateUserAdminDTO } from "./dto/update-user-admin.dto";
import { Actor, UserService } from "./user.service";

const actorOf = (req: Request): Actor => {
  const { id, role } = requireAuthUser(req);
  return { id, role };
};

@injectable()
export class UserController {
  constructor(private readonly userService: UserService) {}

  getMe = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.userService.getMe(userId);
    res.status(200).send(result);
  });

  updateMe = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const result = await this.userService.updateMe(
      userId,
      req.body as UpdateProfileDTO,
    );
    res.status(200).send(result);
  });

  getLoginHistory = asyncHandler(async (req: Request, res: Response) => {
    const { id: userId } = requireAuthUser(req);
    const { page, take } = req.validatedQuery as LoginHistoryQueryDTO;
    const result = await this.userService.getLoginHistory(userId, page, take);
    res.status(200).send(result);
  });

  // ── Admin ──────────────────────────────────────────────────────────────────

  getUserStats = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.userService.getUserStats();
    res.status(200).send(result);
  });

  getUsers = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.userService.getUsers(
      req.validatedQuery as GetUsersDTO,
    );
    res.status(200).send(result);
  });

  getUserById = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.userService.getUserById(Number(req.params.id));
    res.status(200).send(result);
  });

  updateUser = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.userService.updateUser(
      actorOf(req),
      Number(req.params.id),
      req.body as UpdateUserAdminDTO,
    );
    res.status(200).send(result);
  });

  deleteUser = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.userService.deleteUser(
      actorOf(req),
      Number(req.params.id),
    );
    res.status(200).send(result);
  });

  getUserLoginHistory = asyncHandler(async (req: Request, res: Response) => {
    const { page, take } = req.validatedQuery as LoginHistoryQueryDTO;
    const result = await this.userService.getUserLoginHistory(
      Number(req.params.id),
      page,
      take,
    );
    res.status(200).send(result);
  });
}
