import { describe, expect, it } from "vitest";

import { isPlausibleEmail, normalizeEmail } from "./email";

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Ana.Perez@Example.EDU ")).toBe("ana.perez@example.edu");
  });
});

describe("isPlausibleEmail", () => {
  it("accepts ordinary addresses", () => {
    expect(isPlausibleEmail("docente@example.edu.co")).toBe(true);
  });

  it("rejects text that cannot be an address", () => {
    for (const bad of ["", "docente", "docente@", "@example.com", "a b@example.com", "a@b"]) {
      expect(isPlausibleEmail(bad), bad).toBe(false);
    }
  });
});
