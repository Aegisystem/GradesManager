/** Emails are compared lowercased and trimmed everywhere. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** A cheap shape check; Google sign-in proves the address is real. */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
