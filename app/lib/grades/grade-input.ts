/** What a teacher types in a grade cell, and how grades are shown (decimal comma). */

export type Parsed = { ok: true; value: number | null } | { ok: false; error: string };

/** "4,5" → 450 hundredths. Empty means not graded. */
export function parseCriterionValue(raw: string, spec: { kind: "scale" | "points"; maxPoints: number | null }): Parsed {
  const clean = raw.replace(",", ".").trim();
  if (clean === "") return { ok: true, value: null };
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean)) return { ok: false, error: "Escribe un número con máximo dos decimales." };
  const [whole, fraction = ""] = clean.split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  const max = spec.kind === "scale" ? 500 : (spec.maxPoints ?? 0);
  if (value > max) {
    return {
      ok: false,
      error: spec.kind === "scale" ? "La nota va de 0 a 5." : `El máximo es ${String(max / 100).replace(".", ",")} puntos.`,
    };
  }
  return { ok: true, value };
}

/** Hundredths back to what the cell shows: 450 → "4,5", 385 → "3,85". */
export function valueInput(value: number | null): string {
  if (value === null) return "";
  return (value / 100).toString().replace(".", ",");
}

/** A rounded grade such as "4.13" as shown in the UI: "4,13". */
export function formatGrade(fixed: string): string {
  return fixed.replace(".", ",");
}

/** Bonus points stored in thousandths, shown with up to 3 decimals and a decimal comma: 300 → "0,3", 17 → "0,017". */
export function formatBonus(thousandths: number): string {
  return (thousandths / 1000).toFixed(3).replace(/\.?0+$/, "").replace(".", ",");
}
