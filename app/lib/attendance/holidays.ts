/**
 * Colombian public holidays (Ley 51 de 1983, "Ley Emiliani"): fixed dates,
 * Easter-based dates, and holidays moved to the following Monday. Dates are
 * ISO calendar dates (YYYY-MM-DD), computed in UTC so no timezone shifts them.
 */

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Easter Sunday (Gregorian calendar, anonymous algorithm). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(utc(year, month, day));
}

/** The holiday moved to the next Monday unless it already is one. */
function nextMonday(d: Date): Date {
  const weekday = d.getUTCDay(); // 0 Sunday … 6 Saturday
  return weekday === 1 ? d : addDays(d, (8 - weekday) % 7);
}

export function colombianHolidays(year: number): Set<string> {
  const easter = new Date(`${easterSunday(year)}T00:00:00Z`);
  const fixed = [utc(year, 1, 1), utc(year, 5, 1), utc(year, 7, 20), utc(year, 8, 7), utc(year, 12, 8), utc(year, 12, 25)];
  const holyWeek = [addDays(easter, -3), addDays(easter, -2)];
  const moved = [
    utc(year, 1, 6), // Reyes Magos
    utc(year, 3, 19), // San José
    utc(year, 6, 29), // San Pedro y San Pablo
    utc(year, 8, 15), // Asunción de la Virgen
    utc(year, 10, 12), // Día de la Raza
    utc(year, 11, 1), // Todos los Santos
    utc(year, 11, 11), // Independencia de Cartagena
    addDays(easter, 39), // Ascensión del Señor
    addDays(easter, 60), // Corpus Christi
    addDays(easter, 68), // Sagrado Corazón
    // Virgen de Chiquinquirá, created by Ley 2578 of 2026.
    ...(year >= 2026 ? [utc(year, 7, 9)] : []),
  ].map(nextMonday);
  return new Set([...fixed, ...holyWeek, ...moved].map(iso));
}

/** Every date from `from` to `to` (inclusive) falling on one of `weekdays` (1 Monday … 7 Sunday), skipping holidays. */
export function classDates(from: string, to: string, weekdays: number[]): string[] {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const holidays = new Map<number, Set<string>>();
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const weekday = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    if (!weekdays.includes(weekday)) continue;
    const year = d.getUTCFullYear();
    if (!holidays.has(year)) holidays.set(year, colombianHolidays(year));
    if (holidays.get(year)!.has(iso(d))) continue;
    out.push(iso(d));
  }
  return out;
}
