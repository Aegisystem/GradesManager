import { describe, expect, it } from "vitest";

import { Ratio } from "./ratio";

describe("Ratio", () => {
  it("keeps fractions exact where binary floats drift", () => {
    // 0.1 + 0.2 is 0.30000000000000004 in floats.
    expect(Ratio.of(1, 10).add(Ratio.of(2, 10)).equals(Ratio.of(3, 10))).toBe(true);
    expect(Ratio.of(2, 3).mul(Ratio.of(3, 4)).toString()).toBe("1/2");
  });

  it("rounds half-up to two decimals, so 2.995 becomes 3.00", () => {
    expect(Ratio.of(2995, 1000).toFixed(2)).toBe("3.00");
    expect(Ratio.of(29949, 10000).toFixed(2)).toBe("2.99");
    expect(Ratio.of(1, 3).toFixed(2)).toBe("0.33");
    expect(Ratio.of(2, 3).toFixed(2)).toBe("0.67");
    expect(Ratio.of(5, 1).toFixed(2)).toBe("5.00");
    expect(Ratio.zero().toFixed(2)).toBe("0.00");
  });

  it("handles signs, zero and division by zero", () => {
    expect(Ratio.of(1, -2).toString()).toBe("-1/2");
    expect(Ratio.of(-5, 1000).toFixed(2)).toBe("-0.01");
    expect(Ratio.of(-4, 1000).toFixed(2)).toBe("0.00");
    expect(Ratio.of(7, 2).toFixed(0)).toBe("4");
    expect(() => Ratio.of(1, 0)).toThrow(RangeError);
    expect(() => Ratio.of(1).div(Ratio.zero())).toThrow(RangeError);
  });

  it("subtracts and rounds up for amounts that must be enough", () => {
    expect(Ratio.of(3).sub(Ratio.of(1, 4)).toString()).toBe("11/4");
    expect(Ratio.of(2991, 1000).ceilFixed(2)).toBe("3.00");
    expect(Ratio.of(299, 100).ceilFixed(2)).toBe("2.99");
    expect(Ratio.of(1, 3).ceilFixed(2)).toBe("0.34");
    expect(Ratio.of(-1, 3).ceilFixed(2)).toBe("-0.33");
    expect(Ratio.zero().ceilFixed(2)).toBe("0.00");
  });

  it("compares", () => {
    expect(Ratio.of(3, 1).compare(Ratio.of(299, 100))).toBe(1);
    expect(Ratio.of(3, 1).compare(Ratio.of(300, 100))).toBe(0);
  });
});
