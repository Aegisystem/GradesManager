/** Validation of what a teacher types in the evaluation plan editor. Messages are UI text (Spanish). */
import { parsePercent } from "./weights";

export type Check<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseName(raw: unknown, what = "El nombre"): Check<string> {
  const value = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (value.length === 0) return { ok: false, error: `${what} no puede quedar vacío.` };
  if (value.length > 80) return { ok: false, error: `${what} puede tener máximo 80 caracteres.` };
  return { ok: true, value };
}

export function parseWeight(raw: unknown): Check<number> {
  const value = typeof raw === "string" ? parsePercent(raw) : null;
  return value === null
    ? { ok: false, error: "Escribe un porcentaje entre 0 y 100, con máximo dos decimales." }
    : { ok: true, value };
}

/** Empty means no brief. Only http(s) links are accepted. */
export function parseBriefUrl(raw: unknown): Check<string | null> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value === "") return { ok: true, value: null };
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && value.length <= 500) return { ok: true, value: url.href };
  } catch {
    // fall through
  }
  return { ok: false, error: "Pega un enlace completo que empiece por https://." };
}

/** Points totals in hundredths: "20" → 2000, "12,5" → 1250. */
export function parseMaxPoints(raw: unknown): Check<number> {
  const clean = typeof raw === "string" ? raw.replace(",", ".").trim() : "";
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean)) return { ok: false, error: "Escribe el puntaje total, por ejemplo 20 o 12,5." };
  const [whole, fraction = ""] = clean.split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return value > 0 ? { ok: true, value } : { ok: false, error: "El puntaje total debe ser mayor que 0." };
}

/** Empty means no date. */
export function parseOptionalDate(raw: unknown): Check<string | null> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value === "") return { ok: true, value: null };
  const date = new Date(`${value}T00:00:00Z`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) {
    return { ok: true, value };
  }
  return { ok: false, error: "Escribe una fecha válida." };
}
