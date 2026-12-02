import { describe, expect, it } from "vitest";

import { parseBriefUrl, parseMaxPoints, parseName, parseOptionalDate, parseWeight } from "./plan-input";

describe("plan inputs", () => {
  it("trims names and rejects empty or long ones", () => {
    expect(parseName("  Taller   1 ")).toEqual({ ok: true, value: "Taller 1" });
    expect(parseName("").ok).toBe(false);
    expect(parseName("x".repeat(81)).ok).toBe(false);
  });

  it("reads weights as basis points", () => {
    expect(parseWeight("20")).toEqual({ ok: true, value: 2000 });
    expect(parseWeight("treinta").ok).toBe(false);
  });

  it("accepts only http(s) brief links, or none", () => {
    expect(parseBriefUrl("")).toEqual({ ok: true, value: null });
    expect(parseBriefUrl("https://drive.google.com/file/d/abc").ok).toBe(true);
    for (const bad of ["javascript:alert(1)", "drive.google.com/x", "ftp://x.co/a"]) {
      expect(parseBriefUrl(bad).ok, bad).toBe(false);
    }
  });

  it("reads points totals in hundredths", () => {
    expect(parseMaxPoints("20")).toEqual({ ok: true, value: 2000 });
    expect(parseMaxPoints("12,5")).toEqual({ ok: true, value: 1250 });
    expect(parseMaxPoints("0").ok).toBe(false);
    expect(parseMaxPoints("-3").ok).toBe(false);
  });

  it("accepts an empty or real date", () => {
    expect(parseOptionalDate("")).toEqual({ ok: true, value: null });
    expect(parseOptionalDate("2027-03-15")).toEqual({ ok: true, value: "2027-03-15" });
    expect(parseOptionalDate("2027-02-30").ok).toBe(false);
  });
});
