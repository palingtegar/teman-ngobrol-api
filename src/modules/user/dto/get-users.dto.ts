import { Role, UserStatus } from "../../../generated/prisma/client";
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { PaginationQueryParams } from "../../pagination/dto/pagination.dto";

// Kolom yang boleh dipakai untuk sort — mencegah sort by kolom sensitif
// (pinHash) atau kolom tak dikenal yang bikin Prisma throw 500.
export const USER_SORTABLE_FIELDS = [
  "createdAt",
  "updatedAt",
  "email",
  "fullName",
  "displayName",
  "role",
  "status",
] as const;

export class GetUsersDTO extends PaginationQueryParams {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @IsOptional()
  @IsEnum(Role)
  readonly role?: Role;

  @IsOptional()
  @IsEnum(UserStatus)
  readonly status?: UserStatus;

  @IsOptional()
  @IsIn(USER_SORTABLE_FIELDS)
  readonly sortBy: string = "createdAt";
}
