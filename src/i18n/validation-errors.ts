import { getMetadataStorage, ValidationError } from "class-validator";
import { hasMessageKey, MessageKey, MessageParams, t } from "./index";

export interface FieldError {
  field: string;
  code: MessageKey;
  message: string;
}

export interface ValidationErrorBody {
  code: "VALIDATION_ERROR";
  message: string;
  errors: FieldError[];
}

// Pesan kustom di decorator DTO ditulis sebagai kunci katalog, mis.
// @Matches(re, { message: "validation.pin" }). Formatter ini mengenali kunci
// tersebut; pesan bawaan class-validator (bahasa Inggris) diabaikan dan diganti
// kunci `validation.<namaConstraint>` dengan parameter dari metadata decorator.
const KEY_PATTERN = /^[a-z][\w]*(\.[\w]+)+$/;

function constraintParams(
  target: object,
  property: string,
  constraint: string,
): MessageParams {
  const params: MessageParams = { field: property };
  const metas = getMetadataStorage().getTargetValidationMetadatas(
    target.constructor,
    "",
    true,
    false,
  );
  const meta = metas.find(
    (m) => m.propertyName === property && m.name === constraint,
  );
  const args = meta?.constraints ?? [];

  switch (constraint) {
    case "minLength":
    case "min":
      params.min = args[0];
      break;
    case "maxLength":
    case "max":
      params.max = args[0];
      break;
    case "isIn":
      params.values = (args[0] as unknown[]).join(", ");
      break;
    case "isEnum":
      params.values = Object.values(args[0] as object).join(", ");
      break;
  }
  return params;
}

function keyFor(constraint: string, customMessage: string): MessageKey {
  if (KEY_PATTERN.test(customMessage) && hasMessageKey(customMessage)) {
    return customMessage;
  }
  if (constraint === "whitelistValidation") return "validation.notAllowed";
  const candidate = `validation.${constraint}`;
  return hasMessageKey(candidate) ? candidate : "validation.invalid";
}

export function formatValidationErrors(
  errors: ValidationError[],
): ValidationErrorBody {
  const fieldErrors: FieldError[] = [];

  const walk = (error: ValidationError, prefix = "") => {
    const field = prefix ? `${prefix}.${error.property}` : error.property;
    for (const [constraint, message] of Object.entries(
      error.constraints ?? {},
    )) {
      const code = keyFor(constraint, message);
      const params = error.target
        ? constraintParams(error.target, error.property, constraint)
        : { field };
      params.field = field;
      fieldErrors.push({ field, code, message: t(code, params) });
    }
    for (const child of error.children ?? []) walk(child, field);
  };
  errors.forEach((e) => walk(e));

  return {
    code: "VALIDATION_ERROR",
    // `message` gabungan dipertahankan supaya client lama yang hanya membaca
    // `message` tetap mendapat teks yang berguna.
    message:
      fieldErrors.map((e) => e.message).join(", ") || t("validation.failed"),
    errors: fieldErrors,
  };
}
