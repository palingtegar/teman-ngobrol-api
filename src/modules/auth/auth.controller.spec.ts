import "reflect-metadata";
import { NextFunction, Request, Response } from "express";
import { mockUser } from "../../../test/fixtures/user.fixture";
import { AuthController } from "./auth.controller";

describe("AuthController", () => {
  let controller: AuthController;
  let authService: any;
  let sessionService: any;
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: NextFunction;

  const tokens = { accessToken: "a", refreshToken: "r" };

  beforeEach(() => {
    authService = {
      verifyLoginOtp: jest.fn(),
      verifyLoginPin: jest.fn(),
    };
    sessionService = { refreshToken: jest.fn(), logout: jest.fn() };
    controller = new AuthController(
      authService,
      sessionService,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    req = { body: {}, headers: {}, cookies: {}, ip: "127.0.0.1" };
    res = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      cookie: jest.fn().mockReturnThis(),
      clearCookie: jest.fn().mockReturnThis(),
    };
    next = jest.fn();
  });

  describe("verifyLoginOtp", () => {
    it("web, login selesai → cookie access+refresh, body user tanpa token", async () => {
      authService.verifyLoginOtp.mockResolvedValueOnce({
        pinRequired: false,
        ...tokens,
        ...mockUser(),
      });

      await controller.verifyLoginOtp(req as Request, res as Response, next);

      const cookies = (res.cookie as jest.Mock).mock.calls.map((c) => c[0]);
      expect(cookies).toEqual(
        expect.arrayContaining(["accessToken", "refreshToken"]),
      );
      const body = (res.send as jest.Mock).mock.calls[0][0];
      expect(body).not.toHaveProperty("accessToken");
      expect(body).toHaveProperty("pinRequired", false);
    });

    it("mobile, login selesai → token di body, tanpa cookie", async () => {
      req.headers = { "x-client-platform": "mobile" };
      authService.verifyLoginOtp.mockResolvedValueOnce({
        pinRequired: false,
        ...tokens,
        ...mockUser(),
      });

      await controller.verifyLoginOtp(req as Request, res as Response, next);

      expect(res.cookie).not.toHaveBeenCalled();
      expect((res.send as jest.Mock).mock.calls[0][0]).toMatchObject(tokens);
    });

    it("web, PIN diminta → cookie pinToken, body { pinRequired: true } tanpa token", async () => {
      authService.verifyLoginOtp.mockResolvedValueOnce({
        pinRequired: true,
        pinToken: "pt",
      });

      await controller.verifyLoginOtp(req as Request, res as Response, next);

      expect(res.cookie).toHaveBeenCalledWith(
        "pinToken",
        "pt",
        expect.objectContaining({ httpOnly: true, path: "/api/v1/auth" }),
      );
      expect((res.send as jest.Mock).mock.calls[0][0]).toEqual({
        pinRequired: true,
      });
    });

    it("mobile, PIN diminta → pinToken di body", async () => {
      req.headers = { "x-client-platform": "mobile" };
      authService.verifyLoginOtp.mockResolvedValueOnce({
        pinRequired: true,
        pinToken: "pt",
      });

      await controller.verifyLoginOtp(req as Request, res as Response, next);

      expect(res.cookie).not.toHaveBeenCalled();
      expect((res.send as jest.Mock).mock.calls[0][0]).toEqual({
        pinRequired: true,
        pinToken: "pt",
      });
    });

    it("error diteruskan ke next", async () => {
      const err = new Error("boom");
      authService.verifyLoginOtp.mockRejectedValueOnce(err);
      await controller.verifyLoginOtp(req as Request, res as Response, next);
      expect(next).toHaveBeenCalledWith(err);
    });
  });

  describe("verifyLoginPin", () => {
    it("membaca pinToken dari cookie kalau body kosong, lalu menghapusnya", async () => {
      req.cookies = { pinToken: "from-cookie" };
      req.body = { pin: "482913" };
      authService.verifyLoginPin.mockResolvedValueOnce({
        ...tokens,
        ...mockUser(),
      });

      await controller.verifyLoginPin(req as Request, res as Response, next);

      expect(authService.verifyLoginPin).toHaveBeenCalledWith(
        "from-cookie",
        "482913",
        expect.anything(),
      );
      expect(res.clearCookie).toHaveBeenCalledWith("pinToken", {
        path: "/api/v1/auth",
      });
    });

    it("tanpa pinToken → next(401)", async () => {
      req.body = { pin: "482913" };
      await controller.verifyLoginPin(req as Request, res as Response, next);
      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({ status: 401 }),
      );
    });
  });

  describe("refreshToken", () => {
    it("tanpa token → 401", async () => {
      await controller.refreshToken(req as Request, res as Response, next);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it("dari cookie → sessionService.refreshToken", async () => {
      req.cookies = { refreshToken: "rt" };
      sessionService.refreshToken.mockResolvedValueOnce(tokens);
      await controller.refreshToken(req as Request, res as Response, next);
      expect(sessionService.refreshToken).toHaveBeenCalledWith(
        "rt",
        expect.anything(),
      );
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});
