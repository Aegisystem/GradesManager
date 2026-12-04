import { describe, expect, it } from "vitest";

import { checkWeights, formatPercent, parsePercent, percentInput, splitEvenly } from "./weights";

describe("parsePercent", () => {
  it("reads whole and decimal percentages, with comma or point", () => {
    expect(parsePercent("20")).toBe(2000);
    expect(parsePercent("12,5")).toBe(1250);
    expect(parsePercent("12.5 %")).toBe(1250);
    expect(parsePercent("0.25")).toBe(25);
    expect(parsePercent("100")).toBe(10000);
  });

  it("rejects anything outside 0–100 or with more than two decimals", () => {
    for (const bad of ["", "abc", "-5", "100.01", "101", "12.345", "1e2"]) {
      expect(parsePercent(bad), bad).toBeNull();
    }
  });
});

describe("formatPercent", () => {
  it("prints with a decimal comma and no trailing zeros", () => {
    expect(formatPercent(2000)).toBe("20\u00a0%");
    expect(formatPercent(1250)).toBe("12,5\u00a0%");
    expect(formatPercent(25)).toBe("0,25\u00a0%");
    expect(percentInput(1250)).toBe("12,5");
  });
});

describe("checkWeights", () => {
  it("is complete only at exactly 100%", () => {
    // The real 2026B plan: Talleres 20, five 10s, sustentación 20.
    expect(checkWeights([2000, 1000, 1000, 1000, 1000, 1000, 1000, 2000])).toEqual({ total: 10000, complete: true, missing: 0 });
    expect(checkWeights([2000, 1000])).toEqual({ total: 3000, complete: false, missing: 7000 });
    expect(checkWeights([6000, 5000]).missing).toBe(-1000);
  });
});

describe("splitEvenly", () => {
  it("always adds up to 100 %, the remainder to the first ones", () => {
    expect(splitEvenly(2)).toEqual([5000, 5000]);
    expect(splitEvenly(3)).toEqual([3334, 3333, 3333]);
    expect(splitEvenly(7)).toEqual([1429, 1429, 1429, 1429, 1428, 1428, 1428]);
    for (let n = 1; n <= 30; n++) expect(checkWeights(splitEvenly(n)).complete).toBe(true);
  });
});
