import "reflect-metadata";
import { NextFunction, Request, Response } from "express";
import { mockUser } from "../../../test/fixtures/user.fixture";
import { UserService } from "./user.service";
import { UserController } from "./user.controller";

describe("UserController", () => {
  let userController: UserController;
  let userServiceMock: jest.Mocked<UserService>;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  const mockMeta = {
    page: 1,
    perPage: 10,
    total: 0,
    hasNext: false,
    hasPrevious: false,
  };

  beforeEach(() => {
    userServiceMock = {
      getMe: jest.fn(),
      updateMe: jest.fn(),
      getUsers: jest.fn(),
      getUserById: jest.fn(),
      updateUser: jest.fn(),
      deleteUser: jest.fn(),
      getLoginHistory: jest.fn(),
    } as unknown as jest.Mocked<UserService>;

    userController = new UserController(userServiceMock);

    mockRequest = {
      body: {},
      params: {},
      query: {},
      validatedQuery: { page: 1, take: 10 },
      user: { id: 1, role: "USER" } as any,
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ─── getMe ────────────────────────────────────────────────────────────────

  describe("getMe", () => {
    it("should return 200 with user on success", async () => {
      const user = mockUser();
      userServiceMock.getMe.mockResolvedValueOnce(user as any);

      await userController.getMe(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(user);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Not found");
      userServiceMock.getMe.mockRejectedValueOnce(error);

      await userController.getMe(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── updateMe ─────────────────────────────────────────────────────────────

  describe("updateMe", () => {
    it("should return 200 with updated user on success", async () => {
      const user = mockUser({ fullName: "Updated" });
      userServiceMock.updateMe.mockResolvedValueOnce(user as any);
      mockRequest.body = { fullName: "Updated" };

      await userController.updateMe(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(user);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Update failed");
      userServiceMock.updateMe.mockRejectedValueOnce(error);

      await userController.updateMe(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── getLoginHistory ──────────────────────────────────────────────────────

  describe("getLoginHistory", () => {
    it("should return 200 with login history on success", async () => {
      const historyResult = { data: [], meta: mockMeta };
      userServiceMock.getLoginHistory.mockResolvedValueOnce(
        historyResult as any,
      );

      await userController.getLoginHistory(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(historyResult);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("DB error");
      userServiceMock.getLoginHistory.mockRejectedValueOnce(error);

      await userController.getLoginHistory(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── getUsers ─────────────────────────────────────────────────────────────

  describe("getUsers", () => {
    it("should return 200 with paginated users on success", async () => {
      const usersResult = { data: [], meta: mockMeta };
      userServiceMock.getUsers.mockResolvedValueOnce(usersResult as any);

      await userController.getUsers(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(usersResult);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("DB error");
      userServiceMock.getUsers.mockRejectedValueOnce(error);

      await userController.getUsers(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── getUserById ──────────────────────────────────────────────────────────

  describe("getUserById", () => {
    it("should return 200 with user on success", async () => {
      const user = mockUser();
      userServiceMock.getUserById.mockResolvedValueOnce(user as any);
      mockRequest.params = { id: String(user.id) };

      await userController.getUserById(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(user);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Not found");
      userServiceMock.getUserById.mockRejectedValueOnce(error);
      mockRequest.params = { id: "999" };

      await userController.getUserById(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── updateUser ───────────────────────────────────────────────────────────

  describe("updateUser", () => {
    it("should return 200 with updated user on success", async () => {
      const user = mockUser();
      userServiceMock.updateUser.mockResolvedValueOnce(user as any);
      mockRequest.params = { id: "2" };
      mockRequest.body = { role: "ADMIN" };

      await userController.updateUser(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(user);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Not allowed");
      userServiceMock.updateUser.mockRejectedValueOnce(error);
      mockRequest.params = { id: "1" };

      await userController.updateUser(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });

  // ─── deleteUser ───────────────────────────────────────────────────────────

  describe("deleteUser", () => {
    it("should return 200 with success message on success", async () => {
      const message = { message: "User berhasil dihapus" };
      userServiceMock.deleteUser.mockResolvedValueOnce(message);
      mockRequest.params = { id: "2" };

      await userController.deleteUser(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.send).toHaveBeenCalledWith(message);
    });

    it("should call next with error on failure", async () => {
      const error = new Error("Not found");
      userServiceMock.deleteUser.mockRejectedValueOnce(error);
      mockRequest.params = { id: "999" };

      await userController.deleteUser(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });
});
