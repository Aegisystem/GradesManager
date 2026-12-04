import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import * as plan from "./plan.server";
import { getMyGrades, publishActivity } from "./publishing.server";
import { applyRoster, diffRoster, getSectionRoster, importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const ana = { code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" };
const bruno = { code: "2220270002", name: "BRUNO PRUEBA", email: "bruno@example.edu" };
const carla = { code: "2220270003", name: "CARLA PRUEBA", email: "carla@example.edu" };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let db: ReturnType<typeof createTestDb>;
let sectionId: string;

beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    { termCode: "2027A", subjectCode: "22A57", subjectName: "INGENIERIA DE SOFTWARE", sectionNumber: "01", teacherName: null, students: [ana, bruno] },
  ]);
  sectionId = (await listMySections(db, teacherActor, TEACHER)).teaching[0].id;
});

const roster = async () => (await getSectionRoster(db, teacherActor, TEACHER, sectionId))!.students.map((s) => s.code);

describe("re-uploading a roster", () => {
  it("shows the diff and changes nothing until confirmed", async () => {
    const next = [{ ...ana, name: "ANA MARIA PRUEBA" }, carla];
    const diff = await diffRoster(db, teacherActor, TEACHER, sectionId, next);
    expect(diff).toMatchObject({
      joining: [carla],
      leaving: [{ code: bruno.code, name: bruno.name }],
      restored: [],
      changed: [{ code: ana.code, before: { name: "ANA PRUEBA" }, after: { name: "ANA MARIA PRUEBA" } }],
      unchanged: 0,
    });
    expect(await roster()).toEqual([ana.code, bruno.code]);
    ok(await applyRoster(db, teacherActor, TEACHER, sectionId, next, diff.signature));
    expect(await roster()).toEqual([ana.code, carla.code]);
  });

  it("refuses to apply a diff the teacher did not see", async () => {
    const seen = await diffRoster(db, teacherActor, TEACHER, sectionId, [ana]);
    const result = await applyRoster(db, teacherActor, TEACHER, sectionId, [ana, carla], seen.signature);
    expect(result.ok).toBe(false);
    expect(result.diff.joining).toEqual([carla]);
    expect(await roster()).toEqual([ana.code, bruno.code]);
  });

  it("keeps a withdrawn student's grades, hides them from grading, lets them read their grades, and restores them", async () => {
    const ctx = { db, actor: teacherActor, person: TEACHER, sectionId };
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "100" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Parcial 1", briefUrl: "" })).id;
    const crit = ok(await plan.addCriterion(ctx, act, { name: "Total", weight: "100", kind: "scale", maxPoints: "" })).id;
    const brunoRow = (await getGradingSheet(ctx, act)).rows[1].enrollmentId;
    ok(await saveGradeRow(ctx, act, brunoRow, { values: { [crit]: "4" }, late: false, notSubmitted: false, feedback: "" }, "u1"));
    ok(await publishActivity(ctx, act, "u1"));

    const without = await diffRoster(db, teacherActor, TEACHER, sectionId, [ana]);
    ok(await applyRoster(db, teacherActor, TEACHER, sectionId, [ana], without.signature));
    expect((await getGradingSheet(ctx, act)).rows.map((r) => r.code)).toEqual([ana.code]);
    const mine = await getMyGrades({ db, actor: nobody, person: { email: bruno.email, emailVerified: true }, sectionId });
    expect(mine.withdrawn).toBe(true);
    expect(mine.activities[0].grade).toEqual({ state: "graded", fixed: "4.00" });

    const back = await diffRoster(db, teacherActor, TEACHER, sectionId, [ana, bruno]);
    expect(back.restored).toEqual([{ code: bruno.code, name: bruno.name }]);
    ok(await applyRoster(db, teacherActor, TEACHER, sectionId, [ana, bruno], back.signature));
    expect((await getGradingSheet(ctx, act)).rows.find((r) => r.code === bruno.code)?.grade).toEqual({ state: "graded", fixed: "4.00" });
  });

  it("is only for the section's teacher and admins", async () => {
    await expect(diffRoster(db, nobody, { email: ana.email, emailVerified: true }, sectionId, [ana])).rejects.toBeInstanceOf(Forbidden);
  });
});
