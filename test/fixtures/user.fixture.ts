import {
  PinPolicy,
  Role,
  User,
  UserStatus,
} from "../../src/generated/prisma/client";

let idCounter = 1;

export const mockUser = (overrides: Partial<User> = {}): User => {
  const id = idCounter++;
  return {
    id,
    publicId: `public-${id}`,
    email: `user${id}@example.com`,
    passwordHash: null,
    pinHash: null,
    pinPolicy: PinPolicy.ALWAYS,
    pinFailedAttempts: 0,
    pinLockedUntil: null,
    fullName: `User ${id}`,
    displayName: `User${id}`,
    phone: null,
    avatarUrl: null,
    locale: "id",
    role: Role.USER,
    status: UserStatus.ACTIVE,
    deletedAt: null,
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
    updatedAt: new Date("2024-01-01T00:00:00.000Z"),
    ...overrides,
  };
};

export const mockUsers = (n: number, overrides: Partial<User> = {}): User[] => {
  return Array.from({ length: n }, () => mockUser(overrides));
};
