const DAY = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "America/Bogota",
});

const CALENDAR_DAY = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** A moment, shown as its day in Colombia: "2 de dic de 2026". */
export function formatDay(moment: Date): string {
  return DAY.format(moment);
}

/** A calendar date stored as YYYY-MM-DD, shown as "1 de feb de 2027" with no timezone shift. */
export function formatCalendarDate(isoDate: string): string {
  return CALENDAR_DAY.format(new Date(`${isoDate}T00:00:00Z`));
}
