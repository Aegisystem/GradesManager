import { describe, expect, it } from "vitest";

import { isAdminEmail } from "./admin-emails";

describe("isAdminEmail", () => {
  const list = " Ana.Perez@example.edu , docente@example.com\notra@example.org ";

  it("matches listed emails ignoring case and surrounding spaces", () => {
    expect(isAdminEmail("ana.perez@example.edu", list)).toBe(true);
    expect(isAdminEmail("DOCENTE@example.com", list)).toBe(true);
    expect(isAdminEmail("otra@example.org", list)).toBe(true);
  });

  it("rejects emails that are not listed", () => {
    expect(isAdminEmail("ana@example.edu", list)).toBe(false);
  });

  it("has no admins when the secret is missing or empty", () => {
    expect(isAdminEmail("ana.perez@example.edu", undefined)).toBe(false);
    expect(isAdminEmail("ana.perez@example.edu", "")).toBe(false);
    expect(isAdminEmail("", " , ")).toBe(false);
  });
});
