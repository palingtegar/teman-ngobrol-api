import { describeDtoNull } from "../../../../test/dto-null";
import { UpdateProfileDTO } from "./update-profile.dto";
import { UpdateUserAdminDTO } from "./update-user-admin.dto";

describeDtoNull({
  UpdateProfileDTO: {
    dto: UpdateProfileDTO,
    rejectsNull: ["fullName", "locale"],
    acceptsNull: ["displayName", "phone"],
  },
  UpdateUserAdminDTO: {
    dto: UpdateUserAdminDTO,
    rejectsNull: ["role", "status"],
    acceptsNull: [],
  },
});
