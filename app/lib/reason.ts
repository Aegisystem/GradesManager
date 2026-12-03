/** The reason an Amendment or Plan Change requires (CONTEXT.md). Students read it, so it must say something. */
export const REASON_MAX = 500;

export function parseReason(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const value = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (value.length === 0) return { ok: false, error: "Escribe el motivo del cambio. Tus estudiantes lo verán." };
  if (value.length < 5) return { ok: false, error: "El motivo debe tener al menos 5 caracteres." };
  if (value.length > REASON_MAX) return { ok: false, error: `El motivo puede tener máximo ${REASON_MAX} caracteres.` };
  return { ok: true, value };
}
