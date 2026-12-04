import { describe, expect, it } from "vitest";

import { formatCalendarDate, formatDay, formatShortDate } from "./dates";

describe("formatCalendarDate", () => {
  it("shows the stored day without shifting it by timezone", () => {
    expect(formatCalendarDate("2027-02-01")).toMatch(/^1 de feb\.? de 2027$/);
  });
});

describe("formatDay", () => {
  it("uses the day in Colombia, not UTC", () => {
    // 03:00 UTC on 2 Dec is still 1 Dec in Bogotá (UTC-5).
    expect(formatDay(new Date("2026-12-02T03:00:00Z"))).toMatch(/^1 de dic\.? de 2026$/);
  });
});

describe("formatShortDate", () => {
  it("shows weekday, day and month with no punctuation", () => {
    expect(formatShortDate("2027-02-15")).toBe("lun 15 feb");
  });
});
