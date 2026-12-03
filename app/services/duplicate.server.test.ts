import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { enrollment, historyEntry } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { duplicateSection } from "./duplicate.server";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import * as plan from "./plan.server";
import { publishActivity } from "./publishing.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const OTHER = { email: "otro@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let sourceId: string;
let act: string;

beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await createTerm(db, admin, { code: "2027B", startsOn: "2027-08-01", endsOn: "2027-12-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await inviteTeacher(db, admin, OTHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    {
      termCode: "2027A",
      subjectCode: "22A57",
      subjectName: "INGENIERIA DE SOFTWARE",
      sectionNumber: "01",
      teacherName: null,
      students: [{ code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" }],
    },
  ]);
  sourceId = (await listMySections(db, teacherActor, TEACHER)).teaching[0].id;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId: sourceId };
  const [c1] = (await plan.getPlan(ctx)).periods;
  const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "100" }));
  act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Parcial 1", briefUrl: "https://example.edu/p1" })).id;
  const crit = ok(await plan.addCriterion(ctx, act, { name: "Total", weight: "100", kind: "points", maxPoints: "20" })).id;
  const row = (await getGradingSheet(ctx, act)).rows[0].enrollmentId;
  ok(await saveGradeRow(ctx, act, row, { values: { [crit]: "15" }, late: false, notSubmitted: false, feedback: "" }, "u1"));
  ok(await publishActivity(ctx, act, "u1"));
});

describe("duplicateSection", () => {
  it("copies the plan, activities, rubrics and briefs into a new section, unpublished and without students", async () => {
    const copy = ok(await duplicateSection(db, teacherActor, TEACHER, sourceId, { termCode: "2027B", sectionNumber: "02" }));
    const copyCtx = { ...ctx, sectionId: copy.id };
    const copied = await plan.getPlan(copyCtx);
    expect(copied.section).toMatchObject({ subjectCode: "22A57", sectionNumber: "02", termCode: "2027B" });
    const [a] = copied.periods[0].categories[0].activities;
    expect(a).toMatchObject({ name: "Parcial 1", briefUrl: "https://example.edu/p1", published: false });
    expect(a.criteria).toMatchObject([{ name: "Total", weight: 10000, kind: "points", maxPoints: 2000 }]);
    expect(a.id).not.toBe(act);
    expect(await db.select().from(enrollment).where(eq(enrollment.sectionId, copy.id))).toEqual([]);
    expect(await db.select().from(historyEntry).where(eq(historyEntry.sectionId, copy.id))).toEqual([]);
  });

  it("makes an independent copy: editing one never changes the other", async () => {
    const copy = ok(await duplicateSection(db, teacherActor, TEACHER, sourceId, { termCode: "2027B", sectionNumber: "01" }));
    const copyCtx = { ...ctx, sectionId: copy.id };
    const copiedAct = (await plan.getPlan(copyCtx)).periods[0].categories[0].activities[0].id;
    ok(await plan.updateActivity(copyCtx, copiedAct, { categoryId: (await plan.getPlan(copyCtx)).periods[0].categories[0].id, name: "Parcial uno", briefUrl: "" }));
    expect((await plan.getPlan(ctx)).periods[0].categories[0].activities[0].name).toBe("Parcial 1");
  });

  it("refuses an existing section and someone else's section", async () => {
    expect(await duplicateSection(db, teacherActor, TEACHER, sourceId, { termCode: "2027A", sectionNumber: "01" })).toMatchObject({
      ok: false,
      field: "sectionNumber",
    });
    await expect(duplicateSection(db, teacherActor, OTHER, sourceId, { termCode: "2027B", sectionNumber: "05" })).rejects.toBeInstanceOf(Forbidden);
  });
});
