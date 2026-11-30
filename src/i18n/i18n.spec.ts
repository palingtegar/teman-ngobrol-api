import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  Matches,
  MinLength,
  validate,
} from "class-validator";
import { plainToInstance } from "class-transformer";
import en from "./locales/en.json";
import id from "./locales/id.json";
import {
  DEFAULT_LOCALE,
  getLocale,
  hasMessageKey,
  resolveLocale,
  runWithLocale,
  t,
} from "./index";
import { formatValidationErrors } from "./validation-errors";
import { ApiError } from "../utils/api-error";

// Semua kunci di id.json harus ada di en.json dan sebaliknya, supaya tidak ada
// pesan yang diam-diam jatuh ke bahasa lain.
function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    leaves(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe("i18n catalogs", () => {
  it("id and en have exactly the same keys", () => {
    expect(leaves(en).sort()).toEqual(leaves(id).sort());
  });

  it("every key has the same placeholders in both languages", () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const key of leaves(id)) {
      expect({
        key,
        ph: placeholders(t(key as never, undefined, "en")),
      }).toEqual({
        key,
        ph: placeholders(t(key as never, undefined, "id")),
      });
    }
  });
});

describe("resolveLocale", () => {
  it("defaults to id when header missing or unsupported", () => {
    expect(resolveLocale(undefined)).toBe("id");
    expect(resolveLocale("")).toBe("id");
    expect(resolveLocale("fr-FR,de;q=0.8")).toBe("id");
  });

  it("picks the highest-weighted supported language", () => {
    expect(resolveLocale("en")).toBe("en");
    expect(resolveLocale("en-US,en;q=0.9,id;q=0.8")).toBe("en");
    expect(resolveLocale("fr;q=1, id;q=0.5, en;q=0.9")).toBe("en");
    expect(resolveLocale("fr, id")).toBe("id");
  });
});

describe("t", () => {
  it("uses the default locale outside a request context", () => {
    expect(getLocale()).toBe(DEFAULT_LOCALE);
    expect(t("auth.otp.wrong")).toBe("Kode OTP salah");
  });

  it("uses the locale from runWithLocale", () => {
    runWithLocale("en", () => {
      expect(getLocale()).toBe("en");
      expect(t("auth.otp.wrong")).toBe("Incorrect OTP code");
    });
    expect(getLocale()).toBe("id");
  });

  it("interpolates params and keeps unknown placeholders", () => {
    expect(t("auth.otp.cooldown", { seconds: 42 })).toBe(
      "Tunggu 42 detik sebelum minta kode baru",
    );
    expect(t("auth.pin.wrong", {}, "en")).toBe(
      "Incorrect PIN, {remaining} attempts left",
    );
  });

  it("falls back to the key itself when missing everywhere", () => {
    expect(t("nope.missing" as never)).toBe("nope.missing");
    expect(hasMessageKey("nope.missing")).toBe(false);
    expect(hasMessageKey("auth.pin.wrong")).toBe(true);
  });
});

describe("ApiError", () => {
  it("translates at construction time and exposes the key as code", () => {
    const err = runWithLocale("en", () => new ApiError("user.notFound", 404));
    expect(err.status).toBe(404);
    expect(err.code).toBe("user.notFound");
    expect(err.message).toBe("User not found");
  });
});

class SampleDTO {
  @IsNotEmpty()
  @IsEmail()
  email!: string;

  @MinLength(8)
  name!: string;

  @IsIn(["a", "b"])
  kind!: string;

  @Matches(/^\d{6}$/, { message: "validation.pin" })
  pin!: string;
}

describe("formatValidationErrors", () => {
  const run = async (payload: object, locale: "id" | "en") => {
    const dto = plainToInstance(SampleDTO, payload);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    return runWithLocale(locale, () => formatValidationErrors(errors));
  };

  it("maps constraints to catalog keys with params", async () => {
    const body = await run(
      { email: "x", name: "ab", kind: "z", pin: "12", extra: 1 },
      "en",
    );
    expect(body.code).toBe("VALIDATION_ERROR");
    const byField = Object.fromEntries(
      body.errors.map((e) => [`${e.field}:${e.code}`, e.message]),
    );
    expect(byField["email:validation.isEmail"]).toBe(
      "email must be a valid email",
    );
    expect(byField["name:validation.minLength"]).toBe(
      "name must be at least 8 characters",
    );
    expect(byField["kind:validation.isIn"]).toBe("kind must be one of: a, b");
    expect(byField["pin:validation.pin"]).toBe("PIN must be 6 digits");
    expect(byField["extra:validation.notAllowed"]).toBe(
      "Field extra is not allowed",
    );
    expect(body.message).toContain("email must be a valid email");
  });

  it("translates the same errors to id", async () => {
    const body = await run(
      { email: "x", name: "abcdefgh", kind: "a", pin: "123456" },
      "id",
    );
    expect(body.errors).toEqual([
      {
        field: "email",
        code: "validation.isEmail",
        message: "email harus berupa email yang valid",
      },
    ]);
  });
});
