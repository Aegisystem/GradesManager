import { describe, expect, it } from "vitest";

import { formatBonus, formatGrade, parseCriterionValue } from "./grade-input";

describe("parseCriterionValue", () => {
  it("reads 0–5 grades with comma or point, in hundredths", () => {
    expect(parseCriterionValue("4,5", { kind: "scale", maxPoints: null })).toEqual({ ok: true, value: 450 });
    expect(parseCriterionValue("3.85", { kind: "scale", maxPoints: null })).toEqual({ ok: true, value: 385 });
    expect(parseCriterionValue("5", { kind: "scale", maxPoints: null })).toEqual({ ok: true, value: 500 });
  });

  it("treats an empty cell as not graded", () => {
    expect(parseCriterionValue("  ", { kind: "scale", maxPoints: null })).toEqual({ ok: true, value: null });
  });

  it("rejects grades outside 0–5 or with more than two decimals", () => {
    for (const bad of ["5.1", "-1", "4,555", "abc"]) {
      expect(parseCriterionValue(bad, { kind: "scale", maxPoints: null }).ok, bad).toBe(false);
    }
  });

  it("reads points up to the criterion's total", () => {
    expect(parseCriterionValue("17,5", { kind: "points", maxPoints: 2000 })).toEqual({ ok: true, value: 1750 });
    expect(parseCriterionValue("21", { kind: "points", maxPoints: 2000 }).ok).toBe(false);
  });
});

describe("formatGrade", () => {
  it("shows two decimals with a decimal comma", () => {
    expect(formatGrade("4.13")).toBe("4,13");
  });
});

describe("formatBonus", () => {
  it("shows thousandths with up to 3 decimals and a decimal comma", () => {
    expect(formatBonus(300)).toBe("0,3");
    expect(formatBonus(17)).toBe("0,017");
    expect(formatBonus(1250)).toBe("1,25");
    expect(formatBonus(5000)).toBe("5");
  });
});
