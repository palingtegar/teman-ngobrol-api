import { Role, UserStatus } from "../../../generated/prisma/client";
import { IsEnum } from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";

// Kedua kolom NOT NULL: `null` ditolak 400 di sini, bukan lolos ke Prisma
// lalu jadi 500.
export class UpdateUserAdminDTO {
  @OptionalNotNull()
  @IsEnum(Role)
  readonly role?: Role;

  @OptionalNotNull()
  @IsEnum(UserStatus)
  readonly status?: UserStatus;
}
