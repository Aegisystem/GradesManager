import { describe, expect, it } from "vitest";

import { colombianHolidays, easterSunday } from "./holidays";

describe("easterSunday", () => {
  it("matches known Easter dates", () => {
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2025)).toBe("2025-04-20");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    expect(easterSunday(2028)).toBe("2028-04-16");
  });
});

describe("colombianHolidays", () => {
  it("lists 2025: fixed dates, Easter-based dates and Ley Emiliani moves to Monday", () => {
    expect([...colombianHolidays(2025)].sort()).toEqual([
      "2025-01-01",
      "2025-01-06",
      "2025-03-24",
      "2025-04-17",
      "2025-04-18",
      "2025-05-01",
      "2025-06-02",
      "2025-06-23",
      "2025-06-30",
      "2025-07-20",
      "2025-08-07",
      "2025-08-18",
      "2025-10-13",
      "2025-11-03",
      "2025-11-17",
      "2025-12-08",
      "2025-12-25",
    ]);
  });

  it("lists 2026", () => {
    expect([...colombianHolidays(2026)].sort()).toEqual([
      "2026-01-01",
      "2026-01-12",
      "2026-03-23",
      "2026-04-02",
      "2026-04-03",
      "2026-05-01",
      "2026-05-18",
      "2026-06-08",
      "2026-06-15",
      "2026-06-29",
      "2026-07-13",
      "2026-07-20",
      "2026-08-07",
      "2026-08-17",
      "2026-10-12",
      "2026-11-02",
      "2026-11-16",
      "2026-12-08",
      "2026-12-25",
    ]);
  });

  it("lists 2027 and 2028, with the Virgen de Chiquinquirá holiday (Ley 2578 of 2026)", () => {
    expect([...colombianHolidays(2027)].sort()).toEqual([
      "2027-01-01", "2027-01-11", "2027-03-22", "2027-03-25", "2027-03-26", "2027-05-01", "2027-05-10", "2027-05-31",
      "2027-06-07", "2027-07-05", "2027-07-12", "2027-07-20", "2027-08-07", "2027-08-16", "2027-10-18", "2027-11-01",
      "2027-11-15", "2027-12-08", "2027-12-25",
    ]);
    expect(colombianHolidays(2028).has("2028-07-10")).toBe(true);
    expect(colombianHolidays(2025).has("2025-07-14")).toBe(false);
  });

  it("moves a holiday that falls on a Monday nowhere, and fixed holidays never move", () => {
    const h2027 = colombianHolidays(2027);
    // Easter 2027 is March 28: Holy Thursday and Friday are March 25 and 26.
    expect(h2027.has("2027-03-25")).toBe(true);
    expect(h2027.has("2027-03-26")).toBe(true);
    // Reyes 2027 falls on a Wednesday → Monday January 11.
    expect(h2027.has("2027-01-11")).toBe(true);
    expect(h2027.has("2027-01-06")).toBe(false);
    // July 20, 2027 is a Tuesday and stays.
    expect(h2027.has("2027-07-20")).toBe(true);
  });
});
