import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { CLOSED_ERROR, closeSection, reopenSection } from "./closing.server";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import { listSectionHistory } from "./history.server";
import * as plan from "./plan.server";
import { getMyGrades, publishActivity } from "./publishing.server";
import { applyRoster, diffRoster, importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const ana = { code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let act: string;
let crit: string;
let row: string;
let cat: string;

beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    { termCode: "2027A", subjectCode: "22A57", subjectName: "INGENIERIA DE SOFTWARE", sectionNumber: "01", teacherName: null, students: [ana] },
  ]);
  const sectionId = (await listMySections(db, teacherActor, TEACHER)).teaching[0].id;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId };
  const [c1] = (await plan.getPlan(ctx)).periods;
  cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "100" })).id;
  act = ok(await plan.addActivity(ctx, { categoryId: cat, name: "Parcial 1", briefUrl: "" })).id;
  crit = ok(await plan.addCriterion(ctx, act, { name: "Total", weight: "100", kind: "scale", maxPoints: "" })).id;
  row = (await getGradingSheet(ctx, act)).rows[0].enrollmentId;
  ok(await saveGradeRow(ctx, act, row, { ...blank, values: { [crit]: "4" } }, "u1"));
  ok(await publishActivity(ctx, act, "u1"));
});

describe("a closed section", () => {
  it("rejects every write on the server: grades, plan, roster and publishing", async () => {
    ok(await closeSection(ctx, "u1"));
    expect(await saveGradeRow(ctx, act, row, { ...blank, values: { [crit]: "5" }, reason: "Corrección" }, "u1")).toEqual({
      ok: false,
      errors: { row: CLOSED_ERROR },
    });
    expect(await plan.addActivity(ctx, { categoryId: cat, name: "Parcial 2", briefUrl: "" })).toMatchObject({ ok: false, error: CLOSED_ERROR });
    expect(await plan.reweightPlan(ctx, { [cat]: "100" }, "x", "u1")).toMatchObject({ ok: false, error: CLOSED_ERROR });
    expect(await plan.reweightRubric(ctx, act, { [crit]: "100" }, "Ajuste", "u1")).toMatchObject({ ok: false, error: CLOSED_ERROR });
    const next = [ana, { code: "2220270009", name: "ZOE PRUEBA", email: "zoe@example.edu" }];
    const diff = await diffRoster(db, teacherActor, TEACHER, ctx.sectionId, next);
    expect(await applyRoster(db, teacherActor, TEACHER, ctx.sectionId, next, diff.signature)).toMatchObject({ ok: false, closed: true });
    expect(await publishActivity(ctx, act, "u1")).toMatchObject({ ok: false });
    expect((await getGradingSheet(ctx, act)).closed).toBe(true);
    expect((await getGradingSheet(ctx, act)).rows[0].grade).toEqual({ state: "graded", fixed: "4.00" });
  });

  it("stays visible to its students", async () => {
    ok(await closeSection(ctx, "u1"));
    const mine = await getMyGrades({ db, actor: nobody, person: { email: ana.email, emailVerified: true }, sectionId: ctx.sectionId });
    expect(mine.activities[0].grade).toEqual({ state: "graded", fixed: "4.00" });
  });

  it("reopens only with a reason, and both steps go to History", async () => {
    ok(await closeSection(ctx, "u1"));
    expect(await closeSection(ctx, "u1")).toMatchObject({ ok: false });
    expect(await reopenSection(ctx, "", "u1")).toMatchObject({ ok: false, field: "reason" });
    ok(await reopenSection(ctx, "Faltó calificar un taller", "u1"));
    ok(await saveGradeRow(ctx, act, row, { ...blank, values: { [crit]: "5" }, reason: "Corrección" }, "u1"));
    expect((await listSectionHistory(ctx)).map((e) => [e.kind, e.reason])).toEqual([
      ["amendment", "Corrección"],
      ["reopening", "Faltó calificar un taller"],
      ["closing", null],
      ["publication", null],
    ]);
  });

  it("is closed and reopened only by its teacher or an admin", async () => {
    await expect(closeSection({ ...ctx, actor: nobody, person: { email: ana.email, emailVerified: true } }, "u9")).rejects.toBeInstanceOf(Forbidden);
  });
});
