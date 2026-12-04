import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { assignActivities, inviteAssistant, listAssistants, listMyAssisting, removeAssistant } from "./assistants.server";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import { listSectionHistory } from "./history.server";
import * as plan from "./plan.server";
import { getMyGrades, publishActivity } from "./publishing.server";
import { getGradebook } from "./section-grades.server";
import { importRoster, listMySections, sectionRoleOf } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
// The monitor is a student in another section.
const MONITOR = { email: "monitor@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let tactx: plan.PlanContext;
let otherSection: string;
let assigned: string;
let notAssigned: string;
let crit: Record<string, string>;
let row: string;
let cat: string;

beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  const block = (sectionNumber: string, students: { code: string; name: string; email: string }[]) => ({
    termCode: "2027A",
    subjectCode: "22A57",
    subjectName: "INGENIERIA DE SOFTWARE",
    sectionNumber,
    teacherName: null,
    students,
  });
  await importRoster(db, teacherActor, TEACHER.email, [
    block("01", [{ code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" }]),
    block("02", [{ code: "2220270099", name: "MONITOR PRUEBA", email: MONITOR.email }]),
  ]);
  const sections = (await listMySections(db, teacherActor, TEACHER)).teaching;
  const sectionId = sections.find((s) => s.sectionNumber === "01")!.id;
  otherSection = sections.find((s) => s.sectionNumber === "02")!.id;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId };
  tactx = { db, actor: nobody, person: MONITOR, sectionId };
  const [c1] = (await plan.getPlan(ctx)).periods;
  cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "100" })).id;
  assigned = ok(await plan.addActivity(ctx, { categoryId: cat, name: "Taller 1", briefUrl: "" })).id;
  notAssigned = ok(await plan.addActivity(ctx, { categoryId: cat, name: "Taller 2", briefUrl: "" })).id;
  crit = {
    [assigned]: ok(await plan.addCriterion(ctx, assigned, { name: "Entrega", weight: "100", kind: "scale", maxPoints: "" })).id,
    [notAssigned]: ok(await plan.addCriterion(ctx, notAssigned, { name: "Entrega", weight: "100", kind: "scale", maxPoints: "" })).id,
  };
  row = (await getGradingSheet(ctx, assigned)).rows[0].enrollmentId;
  ok(await inviteAssistant(ctx, MONITOR.email));
  const [a] = await listAssistants(ctx);
  ok(await assignActivities(ctx, a.id, [assigned]));
});

describe("teaching assistants", () => {
  it("are a role per section: assistant in one, student in another", async () => {
    expect(await sectionRoleOf(db, MONITOR, ctx.sectionId)).toBe("teachingAssistant");
    expect(await sectionRoleOf(db, MONITOR, otherSection)).toBe("student");
    expect((await listMyAssisting(db, MONITOR)).map((s) => [s.id, s.activities.map((a) => a.name)])).toEqual([[ctx.sectionId, ["Taller 1"]]]);
  });

  it("grade only assigned activities, and only before they are published", async () => {
    ok(await saveGradeRow(tactx, assigned, row, { ...blank, values: { [crit[assigned]]: "4" } }, "u-monitor"));
    await expect(getGradingSheet(tactx, notAssigned)).rejects.toBeInstanceOf(Forbidden);
    await expect(saveGradeRow(tactx, notAssigned, row, { ...blank, values: { [crit[notAssigned]]: "4" } }, "u-monitor")).rejects.toBeInstanceOf(Forbidden);
    ok(await publishActivity(ctx, assigned, "u1"));
    await expect(
      saveGradeRow(tactx, assigned, row, { ...blank, values: { [crit[assigned]]: "5" }, reason: "Corrección" }, "u-monitor"),
    ).rejects.toBeInstanceOf(Forbidden);
  });

  it("cannot publish, change the plan, or see current grades, final grades or History", async () => {
    await expect(publishActivity(tactx, assigned, "u-monitor")).rejects.toBeInstanceOf(Forbidden);
    await expect(plan.addActivity(tactx, { categoryId: cat, name: "Taller 3", briefUrl: "" })).rejects.toBeInstanceOf(Forbidden);
    await expect(plan.reweightPlan(tactx, { [cat]: "100" }, "x", "u-monitor")).rejects.toBeInstanceOf(Forbidden);
    await expect(getGradebook(tactx)).rejects.toBeInstanceOf(Forbidden);
    await expect(listSectionHistory(tactx)).rejects.toBeInstanceOf(Forbidden);
    await expect(getMyGrades(tactx)).rejects.toBeInstanceOf(Forbidden);
    await expect(listAssistants(tactx)).rejects.toBeInstanceOf(Forbidden);
  });

  it("cannot be a student of the same section", async () => {
    expect(await inviteAssistant(ctx, "ana@example.edu")).toMatchObject({ ok: false, field: "email" });
  });

  it("lose access when removed", async () => {
    const [a] = await listAssistants(ctx);
    ok(await removeAssistant(ctx, a.id));
    expect(await sectionRoleOf(db, MONITOR, ctx.sectionId)).toBeNull();
    await expect(getGradingSheet(tactx, assigned)).rejects.toBeInstanceOf(Forbidden);
  });
});
