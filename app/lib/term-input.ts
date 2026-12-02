/** Validation of a Term as the admin types it. Messages are UI text (Spanish). */

export type TermInput = { code: string; startsOn: string; endsOn: string };
export type TermErrors = Partial<Record<keyof TermInput, string>>;
export type ParsedTerm = { ok: true; value: TermInput } | { ok: false; errors: TermErrors };

const MAX_TERM_DAYS = 366;
const MIN_YEAR = 2020;
const MAX_YEAR = 2100;

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

export function parseTermInput(raw: TermInput): ParsedTerm {
  const code = raw.code.trim().toUpperCase();
  const startsOn = raw.startsOn.trim();
  const endsOn = raw.endsOn.trim();
  const errors: TermErrors = {};

  if (!/^\d{4}[AB]$/.test(code)) errors.code = "Usa el año y el semestre, A o B; por ejemplo 2027A.";
  else {
    const year = Number(code.slice(0, 4));
    if (year < MIN_YEAR || year > MAX_YEAR) errors.code = `El año debe estar entre ${MIN_YEAR} y ${MAX_YEAR}.`;
    else if (isRealDate(startsOn) && startsOn.slice(0, 4) !== code.slice(0, 4))
      errors.code = `El periodo ${code} debe empezar en ${code.slice(0, 4)}.`;
  }
  if (!isRealDate(startsOn)) errors.startsOn = "Escribe una fecha de inicio válida.";
  if (!isRealDate(endsOn)) errors.endsOn = "Escribe una fecha de fin válida.";
  if (!errors.startsOn && !errors.endsOn) {
    const days = daysBetween(startsOn, endsOn);
    if (days <= 0) errors.endsOn = "La fecha de fin debe ser posterior a la de inicio.";
    else if (days > MAX_TERM_DAYS) errors.endsOn = "Un periodo no puede durar más de un año.";
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { code, startsOn, endsOn } };
}
