import { describeDtoNull } from "../../../../test/dto-null";
import { PresignDTO } from "./presign.dto";

describeDtoNull({
  PresignDTO: { dto: PresignDTO, rejectsNull: ["folder"], acceptsNull: [] },
});
