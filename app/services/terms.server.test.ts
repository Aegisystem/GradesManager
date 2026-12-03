import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { createTerm, listTerms, listTermsForAdmin, updateTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };

const input = { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" };

let db: ReturnType<typeof createTestDb>;
beforeEach(() => {
  db = createTestDb();
});

describe("createTerm", () => {
  it("stores a valid term", async () => {
    expect((await createTerm(db, admin, input)).ok).toBe(true);
    const [row] = await listTerms(db);
    expect(row).toMatchObject(input);
  });

  it("refuses a second term with the same code", async () => {
    await createTerm(db, admin, input);
    const again = await createTerm(db, admin, { ...input, code: "2027a" });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.errors.code).toBeDefined();
  });

  it("returns field errors for invalid input", async () => {
    const result = await createTerm(db, admin, { ...input, endsOn: "2027-01-01" });
    expect(result.ok).toBe(false);
    expect(await listTerms(db)).toHaveLength(0);
  });

  it("is forbidden to anyone but an admin", async () => {
    await expect(createTerm(db, teacherActor, input)).rejects.toBeInstanceOf(Forbidden);
    expect(await listTerms(db)).toHaveLength(0);
  });
});

describe("updateTerm", () => {
  it("changes the dates of an existing term", async () => {
    await createTerm(db, admin, input);
    const [row] = await listTerms(db);
    expect((await updateTerm(db, admin, row.id, { ...input, endsOn: "2027-06-12" })).ok).toBe(true);
    const [after] = await listTerms(db);
    expect(after.endsOn).toBe("2027-06-12");
  });

  it("refuses to take the code of another term", async () => {
    await createTerm(db, admin, input);
    await createTerm(db, admin, { code: "2027B", startsOn: "2027-08-01", endsOn: "2027-11-28" });
    const b = (await listTerms(db)).find((t) => t.code === "2027B")!;
    const result = await updateTerm(db, admin, b.id, { ...input, code: "2027A" });
    expect(result.ok).toBe(false);
  });

  it("is forbidden to anyone but an admin", async () => {
    await createTerm(db, admin, input);
    const [row] = await listTerms(db);
    await expect(updateTerm(db, teacherActor, row.id, input)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("updateTerm with an unknown id", () => {
  it("reports that the term was not found", async () => {
    const result = await updateTerm(db, admin, "missing", input);
    expect(result).toEqual({ ok: false, errors: { code: "No encontramos ese periodo." } });
  });
});

describe("listTermsForAdmin", () => {
  it("is forbidden to anyone but an admin", async () => {
    await expect(listTermsForAdmin(db, teacherActor)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("listTerms", () => {
  it("lists the most recent term first", async () => {
    await createTerm(db, admin, input);
    await createTerm(db, admin, { code: "2027B", startsOn: "2027-08-01", endsOn: "2027-11-28" });
    expect((await listTerms(db)).map((t) => t.code)).toEqual(["2027B", "2027A"]);
  });
});
