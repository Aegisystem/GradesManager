import { describe, expect, it } from "vitest";

import { parseTermInput } from "./term-input";

describe("parseTermInput", () => {
  it("accepts a term code with its dates and uppercases the code", () => {
    expect(parseTermInput({ code: " 2027a ", startsOn: "2027-02-01", endsOn: "2027-06-05" })).toEqual({
      ok: true,
      value: { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" },
    });
  });

  it("rejects codes that are not a year plus one letter", () => {
    const result = parseTermInput({ code: "27-1", startsOn: "2027-02-01", endsOn: "2027-06-05" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.code).toBeDefined();
  });

  it("rejects dates that do not exist", () => {
    const result = parseTermInput({ code: "2027A", startsOn: "2027-02-30", endsOn: "2027-06-05" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.startsOn).toBeDefined();
  });

  it("rejects an end date on or before the start date", () => {
    const result = parseTermInput({ code: "2027A", startsOn: "2027-06-05", endsOn: "2027-06-05" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.endsOn).toBeDefined();
  });

  it("accepts only semester A or B", () => {
    const result = parseTermInput({ code: "2027C", startsOn: "2027-02-01", endsOn: "2027-06-05" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.code).toBeDefined();
  });

  it("requires the code's year to be the year the term starts", () => {
    const result = parseTermInput({ code: "2026A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.code).toBeDefined();
  });

  it("rejects years outside a sensible range", () => {
    const result = parseTermInput({ code: "0001A", startsOn: "0001-02-01", endsOn: "0001-06-05" });
    expect(result.ok).toBe(false);
  });

  it("rejects a term longer than a year", () => {
    const result = parseTermInput({ code: "2027A", startsOn: "2027-01-01", endsOn: "2028-02-01" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.endsOn).toBeDefined();
  });
});
