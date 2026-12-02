export const NO_DATABASE_STATUS = "Sin datos de la base";

/** Text shown on the home page for the `status` row read from D1. */
export function describeDatabaseStatus(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : NO_DATABASE_STATUS;
}
