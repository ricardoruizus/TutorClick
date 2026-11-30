export const MAX_GIVEN_NAMES_LENGTH = 80;
export const MAX_SURNAME_LENGTH = 40;

const GIVEN_NAMES_PATTERN = /^\p{L}[\p{L}\p{M}]*(?:[ '’-]\p{L}[\p{L}\p{M}]*)*$/u;
const SURNAME_PATTERN = /^\p{L}[\p{L}\p{M}]*(?:[-'’]\p{L}[\p{L}\p{M}]*)*$/u;
const EMAIL_PATTERN =
  /^(?=.{1,254}$)(?=.{1,64}@)[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function getGivenNamesValidationError(value: string): string | undefined {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return "Escribe tu nombre o nombres.";
  if (normalized.length > MAX_GIVEN_NAMES_LENGTH) {
    return `Solo se puede ingresar un máximo de ${MAX_GIVEN_NAMES_LENGTH} caracteres.`;
  }
  if (!GIVEN_NAMES_PATTERN.test(normalized)) {
    return "Debe usar nombres reales; ingresa solo letras, espacios, guiones o apóstrofos.";
  }
}

export function getSurnameValidationError(
  value: string,
  surname: "paterno" | "materno",
): string | undefined {
  const normalized = value.trim();
  if (!normalized) return `Escribe tu apellido ${surname}.`;
  if (normalized.length > MAX_SURNAME_LENGTH) {
    return `Solo se puede ingresar un máximo de ${MAX_SURNAME_LENGTH} caracteres.`;
  }
  if (!SURNAME_PATTERN.test(normalized)) {
    return "Debe usar apellidos reales; ingresa una sola palabra con letras, guiones o apóstrofos.";
  }
}

export function isValidEmailAddress(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}
