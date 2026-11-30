import { Transform } from "class-transformer";
import {
  IsEmail,
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { OptionalNotNull } from "../../../utils/optional-field";
import {
  toUpperCode,
  VOUCHER_CODE_PATTERN,
} from "../../promotion/dto/voucher.dto";

/** Plan, periode, dan voucher (opsional) untuk preview dan pembuatan tagihan. */
export class CheckoutDTO {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,32}$/)
  readonly planCode!: string;

  @IsInt()
  @Min(1)
  @Max(120)
  readonly intervalMonths!: number;

  @OptionalNotNull()
  @Transform(toUpperCode)
  @Matches(VOUCHER_CODE_PATTERN)
  readonly voucherCode?: string;
}

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const toEmail = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().toLowerCase() : value;
// Spasi dan tanda hubung dibuang; boleh diawali +.
const toPhone = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.replace(/[\s-]/g, "") : value;

/** Membuat tagihan: pilihan plan ditambah identitas pemesan. */
export class CreateCheckoutDTO extends CheckoutDTO {
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  readonly buyerName!: string;

  @Transform(toEmail)
  @IsEmail()
  @MaxLength(254)
  readonly buyerEmail!: string;

  /** Nomor aktif untuk konfirmasi tagihan, mis. 081234567890 atau +6281234567890. */
  @Transform(toPhone)
  @Matches(/^\+?[0-9]{8,15}$/)
  readonly buyerPhone!: string;
}

export class VoucherCodeDTO {
  @Transform(toUpperCode)
  @Matches(VOUCHER_CODE_PATTERN)
  readonly voucherCode!: string;
}
