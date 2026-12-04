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

const MOMENT = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Bogota",
});

/** A moment with its time in Colombia: "3 de dic de 2026, 10:42 a. m.". Format on the server to avoid hydration drift. */
export function formatMoment(moment: Date): string {
  return MOMENT.format(moment);
}

const SHORT_DAY = new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** A calendar date stored as YYYY-MM-DD, short: "lun 15 feb". */
export function formatShortDate(isoDate: string): string {
  return SHORT_DAY.format(new Date(`${isoDate}T00:00:00Z`)).replace(/[.,]/g, "").replace(" de ", " ");
}
