import { IsString, MaxLength } from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";

// Identitas device yang dibuat client. Opsional: tanpa ini login tetap jalan,
// tapi device tidak pernah dianggap tepercaya (PIN NEW_DEVICE selalu diminta).
export class DeviceInfoDTO {
  @OptionalNotNull()
  @IsString()
  @MaxLength(191)
  readonly deviceId?: string;

  @OptionalNotNull()
  @IsString()
  @MaxLength(255)
  readonly deviceLabel?: string;
}
