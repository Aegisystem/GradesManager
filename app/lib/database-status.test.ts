import { describe, expect, it } from "vitest";

import { describeDatabaseStatus, NO_DATABASE_STATUS } from "./database-status";

describe("describeDatabaseStatus", () => {
  it("shows the value stored in D1", () => {
    expect(describeDatabaseStatus("D1 conectada")).toBe("D1 conectada");
  });

  it("falls back when the row is missing or blank", () => {
    expect(describeDatabaseStatus(undefined)).toBe(NO_DATABASE_STATUS);
    expect(describeDatabaseStatus(null)).toBe(NO_DATABASE_STATUS);
    expect(describeDatabaseStatus("   ")).toBe(NO_DATABASE_STATUS);
  });
});
