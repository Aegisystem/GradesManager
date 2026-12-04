/**
 * Weights are stored as integer basis points: 10000 = 100%, 2000 = 20%,
 * 1250 = 12.5%. Integers keep sums exact (ADR 0001: no binary floats).
 */
export const FULL = 10_000;

/** "20", "12,5", "12.5 %" → 2000 / 1250. Null when not a percentage with at most two decimals in 0–100. */
export function parsePercent(raw: string): number | null {
  const clean = raw.replace("%", "").replace(",", ".").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ""] = clean.split(".");
  const bp = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return bp >= 0 && bp <= FULL ? bp : null;
}

/** 1250 → "12,5" (Colombian decimal comma), the form an input shows. */
export function percentInput(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const fraction = String(Math.abs(bp % 100)).padStart(2, "0").replace(/0+$/, "");
  return `${whole}${fraction ? `,${fraction}` : ""}`;
}

/** 1250 → "12,5 %" with a non-breaking space, so the sign never wraps alone. */
export function formatPercent(bp: number): string {
  return `${percentInput(bp)}\u00a0%`;
}

export type WeightCheck = { total: number; complete: boolean; missing: number };

/** Whether a set of weights adds up to exactly 100%. */
export function checkWeights(weights: number[]): WeightCheck {
  const total = weights.reduce((sum, w) => sum + w, 0);
  return { total, complete: total === FULL, missing: FULL - total };
}

/** 100 % split as evenly as basis points allow, the remainder to the first ones: 3 → 3334, 3333, 3333. */
export function splitEvenly(n: number): number[] {
  const base = Math.floor(10000 / n);
  return Array.from({ length: n }, (_, i) => base + (i < 10000 - base * n ? 1 : 0));
}
