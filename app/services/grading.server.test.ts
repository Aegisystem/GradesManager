import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { activity, criterionGrade, enrollment, historyEntry } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import { listSectionHistory } from "./history.server";
import * as plan from "./plan.server";
import { getMyGrades, publishActivity } from "./publishing.server";
import { getGradebook } from "./section-grades.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const OTHER = { email: "otro@example.edu", emailVerified: true };
const students = [
  { code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" },
  { code: "2220270002", name: "BRUNO PRUEBA", email: "bruno@example.edu" },
  { code: "2220270003", name: "CARLA PRUEBA", email: "carla@example.edu" },
];
const block = (sectionNumber: string) => ({
  termCode: "2027A",
  subjectCode: "22A57",
  subjectName: "INGENIERIA DE SOFTWARE",
  sectionNumber,
  teacherName: null,
  students,
});

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let otherCtx: plan.PlanContext;
let activityId: string;
let criteria: { teorico: string; practico: string };
let rows: { ana: string; bruno: string; carla: string };

const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await inviteTeacher(db, admin, OTHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
  await importRoster(db, teacherActor, OTHER.email, [block("02")]);
  const [mine] = (await listMySections(db, teacherActor, TEACHER)).teaching;
  const [theirs] = (await listMySections(db, teacherActor, OTHER)).teaching;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId: mine.id };
  otherCtx = { db, actor: teacherActor, person: OTHER, sectionId: theirs.id };
  const [c1] = (await plan.getPlan(ctx)).periods;
  const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "100" }));
  activityId = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Parcial 2", briefUrl: "" })).id;
  criteria = {
    teorico: ok(await plan.addCriterion(ctx, activityId, { name: "Teórico", weight: "25", kind: "points", maxPoints: "10" })).id,
    practico: ok(await plan.addCriterion(ctx, activityId, { name: "Práctico", weight: "75", kind: "scale", maxPoints: "" })).id,
  };
  const sheet = await getGradingSheet(ctx, activityId);
  const byCode = Object.fromEntries(sheet.rows.map((r) => [r.code, r.enrollmentId]));
  rows = { ana: byCode["2220270001"], bruno: byCode["2220270002"], carla: byCode["2220270003"] };
});

describe("getGradingSheet", () => {
  it("lists the roster in MATR43 order, everyone Pending at first", async () => {
    const sheet = await getGradingSheet(ctx, activityId);
    expect(sheet.activity.criteria.map((c) => c.name)).toEqual(["Teórico", "Práctico"]);
    expect(sheet.rows.map((r) => [r.code, r.grade.state])).toEqual([
      ["2220270001", "pending"],
      ["2220270002", "pending"],
      ["2220270003", "pending"],
    ]);
  });

  it("leaves withdrawn students out", async () => {
    await db.update(enrollment).set({ withdrawnAt: new Date() }).where(eq(enrollment.id, rows.bruno));
    expect((await getGradingSheet(ctx, activityId)).rows.map((r) => r.code)).toEqual(["2220270001", "2220270003"]);
  });
});

describe("saveGradeRow", () => {
  it("stores criterion values and returns the exact activity grade", async () => {
    // Theory 2,25/10 → 1.125; practice 2 → 1.125·0.25 + 2·0.75 = 1.78125
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.teorico]: "2,25", [criteria.practico]: "2" } }, "u1"));
    const sheet = await getGradingSheet(ctx, activityId);
    expect(sheet.rows[0].grade).toEqual({ state: "graded", fixed: "1.78" });
    expect(sheet.rows[0].values).toEqual({ [criteria.teorico]: 225, [criteria.practico]: 200 });
  });

  it("counts an empty criterion as 0 once another is graded, and goes back to Pending when cleared", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "4" } }, "u1"));
    expect((await getGradingSheet(ctx, activityId)).rows[0].grade).toEqual({ state: "graded", fixed: "3.00" });
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "" } }, "u1"));
    expect((await getGradingSheet(ctx, activityId)).rows[0].grade).toEqual({ state: "pending" });
  });

  it("reports each invalid cell under its criterion and saves nothing", async () => {
    const result = await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.teorico]: "11", [criteria.practico]: "5,5" } }, "u1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual([criteria.practico, criteria.teorico].sort());
    expect((await getGradingSheet(ctx, activityId)).rows[0].grade.state).toBe("pending");
  });

  it("makes the grade 0 when the student did not submit, and keeps the grades for when the mark is removed", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, values: { [criteria.practico]: "5" } }, "u1"));
    ok(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, values: { [criteria.practico]: "valor viejo inválido" }, notSubmitted: true }, "u1"));
    let row = (await getGradingSheet(ctx, activityId)).rows[1];
    expect(row.grade).toEqual({ state: "graded", fixed: "0.00", reason: "not-submitted" });
    expect(row.values[criteria.practico]).toBe(500);
    ok(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, values: { [criteria.practico]: "5" }, notSubmitted: false }, "u1"));
    row = (await getGradingSheet(ctx, activityId)).rows[1];
    expect(row.grade).toEqual({ state: "graded", fixed: "3.75" });
  });

  it("leaves criteria that were not sent untouched and records who graded", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.teorico]: "10", [criteria.practico]: "5" } }, "u1"));
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "4" } }, "u2"));
    const row = (await getGradingSheet(ctx, activityId)).rows[0];
    expect(row.values).toEqual({ [criteria.teorico]: 1000, [criteria.practico]: 400 });
    const stored = await db.select().from(criterionGrade).where(eq(criterionGrade.enrollmentId, rows.ana));
    expect(Object.fromEntries(stored.map((g) => [g.criterionId, g.gradedBy]))).toEqual({ [criteria.teorico]: "u1", [criteria.practico]: "u2" });
  });

  it("rejects feedback longer than 2000 characters", async () => {
    const result = await saveGradeRow(ctx, activityId, rows.ana, { ...blank, feedback: "x".repeat(2001) }, "u1");
    expect(result).toMatchObject({ ok: false });
  });

  it("ignores Late when the activity does not require on-time delivery", async () => {
    const cats = (await plan.getPlan(ctx)).periods[0].categories;
    ok(await plan.updateActivity(ctx, activityId, { categoryId: cats[0].id, name: "Parcial 2", briefUrl: "", requiresOnTime: false }));
    ok(await saveGradeRow(ctx, activityId, rows.carla, { ...blank, values: { [criteria.practico]: "4" }, late: true }, "u1"));
    expect((await getGradingSheet(ctx, activityId)).rows[2].late).toBe(false);
  });

  it("blocks changing how a criterion is graded once it has grades", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.teorico]: "8" } }, "u1"));
    expect(await plan.updateCriterion(ctx, criteria.teorico, { name: "Teórico", weight: "25", kind: "points", maxPoints: "5" })).toMatchObject({ ok: false, field: "maxPoints" });
    expect(await plan.updateCriterion(ctx, criteria.teorico, { name: "Teórico", weight: "25", kind: "scale", maxPoints: "" })).toMatchObject({ ok: false, field: "kind" });
    ok(await plan.updateCriterion(ctx, criteria.teorico, { name: "Teoría", weight: "30", kind: "points", maxPoints: "10" }));
  });

  it("gives 0 to a late submission only when on-time delivery is required", async () => {
    const values = { [criteria.teorico]: "10", [criteria.practico]: "5" };
    ok(await saveGradeRow(ctx, activityId, rows.carla, { ...blank, values, late: true }, "u1"));
    expect((await getGradingSheet(ctx, activityId)).rows[2].grade).toEqual({ state: "graded", fixed: "0.00", reason: "late" });
    const cats = (await plan.getPlan(ctx)).periods[0].categories;
    ok(await plan.updateActivity(ctx, activityId, { categoryId: cats[0].id, name: "Parcial 2", briefUrl: "", requiresOnTime: false }));
    expect((await getGradingSheet(ctx, activityId)).rows[2].grade).toEqual({ state: "graded", fixed: "5.00" });
  });

  it("keeps feedback", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, feedback: "  Faltó el diagrama de clases.  " }, "u1"));
    expect((await getGradingSheet(ctx, activityId)).rows[0].feedback).toBe("Faltó el diagrama de clases.");
  });

  it("refuses students of another section, withdrawn students and foreign activities", async () => {
    const theirSheet = await getGradingSheet(otherCtx, await theirActivity());
    expect((await saveGradeRow(ctx, activityId, theirSheet.rows[0].enrollmentId, blank, "u1")).ok).toBe(false);
    await db.update(enrollment).set({ withdrawnAt: new Date() }).where(eq(enrollment.id, rows.bruno));
    expect((await saveGradeRow(ctx, activityId, rows.bruno, blank, "u1")).ok).toBe(false);
    await expect(getGradingSheet(ctx, await theirActivity())).rejects.toBeInstanceOf(Forbidden);
  });

  it("ignores values for criteria of another activity", async () => {
    const theirAct = await theirActivity();
    const [theirCrit] = (await getGradingSheet(otherCtx, theirAct)).activity.criteria;
    const result = await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [theirCrit.id]: "5" } }, "u1");
    expect(result.ok).toBe(false);
  });

  it("is forbidden to students and other teachers", async () => {
    await expect(getGradingSheet({ ...ctx, actor: nobody, person: { email: "ana@example.edu", emailVerified: true } }, activityId)).rejects.toBeInstanceOf(Forbidden);
    await expect(saveGradeRow({ ...ctx, person: OTHER }, activityId, rows.ana, blank, "u1")).rejects.toBeInstanceOf(Forbidden);
  });

  it("turns a change to a published grade into an Amendment that needs a reason and goes to History", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "3" } }, "u1"));
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, activityId));
    const change = { ...blank, values: { [criteria.practico]: "5" } };
    expect(await saveGradeRow(ctx, activityId, rows.ana, change, "u1")).toEqual({
      ok: false,
      errors: { reason: "Escribe el motivo del cambio. Tus estudiantes lo verán." },
    });
    const ana = () => getGradingSheet(ctx, activityId).then((s) => s.rows.find((r) => r.enrollmentId === rows.ana)!);
    expect((await ana()).grade).toEqual({ state: "graded", fixed: "2.25" });

    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...change, reason: "  Recalificación   del punto 2 " }, "u2"));
    expect((await ana()).grade).toEqual({ state: "graded", fixed: "3.75" });
    const [entry] = await listSectionHistory(ctx);
    expect(entry).toMatchObject({ kind: "amendment", enrollmentId: rows.ana, activityId, reason: "Recalificación del punto 2" });
    expect(entry.details).toMatchObject({
      type: "grade",
      activity: "Parcial 2",
      student: "ANA PRUEBA",
      before: { grade: "2.25", criteria: [{ name: "Teórico", value: "" }, { name: "Práctico", value: "3" }] },
      after: { grade: "3.75", criteria: [{ name: "Teórico", value: "" }, { name: "Práctico", value: "5" }] },
    });
    // Saving the same row again changes nothing and records nothing.
    ok(await saveGradeRow(ctx, activityId, rows.ana, change, "u1"));
    expect(await listSectionHistory(ctx)).toHaveLength(1);
  });

  it("never lets a published grade go back to Pending, so it cannot be regraded without a reason", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "2" } }, "u1"));
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, activityId));
    const cleared = { ...blank, values: { [criteria.practico]: "" }, reason: "borrar la nota" };
    expect(await saveGradeRow(ctx, activityId, rows.ana, cleared, "u1")).toMatchObject({ ok: false, errors: { row: expect.stringContaining("Pendiente") } });
  });

  it("records a change of marks alone as an Amendment", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "2" }, late: true, notSubmitted: true }, "u1"));
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, activityId));
    // Unticking Late leaves the grade at 0 (Not Submitted), but it is still a change and must be saved.
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "2" }, notSubmitted: true, reason: "No fue tarde" }, "u1"));
    const ana = (await getGradingSheet(ctx, activityId)).rows.find((r) => r.enrollmentId === rows.ana)!;
    expect(ana.late).toBe(false);
    expect((await listSectionHistory(ctx)).map((e) => e.kind)).toEqual(["amendment"]);
  });

  it("keeps the database triggers that make History append-only", () => {
    const names = db.all<{ name: string }>(sql`select name from sqlite_master where type = 'trigger'`).map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["history_entry_no_update", "history_entry_no_delete"]));
  });

  it("writes no History while the activity is unpublished", async () => {
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "3" } }, "u1"));
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "4" } }, "u1"));
    expect(await listSectionHistory(ctx)).toEqual([]);
  });

  it("keeps History append-only: the database refuses to change or remove an entry", async () => {
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, activityId));
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "4" } }, "u1"));
    expect(() => db.update(historyEntry).set({ reason: "x" }).run()).toThrow(/append-only/);
    expect(() => db.delete(historyEntry).run()).toThrow(/append-only/);
    expect(await listSectionHistory(ctx)).toHaveLength(1);
  });

  it("lets a student who is still Pending get a first grade after publishing, then locks it (ADR 0003)", async () => {
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, activityId));
    // Feedback alone keeps the row Pending, so it can still be graded afterwards.
    ok(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, feedback: "Entrega pendiente." }, "u1"));
    ok(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, values: { [criteria.practico]: "4" } }, "u1"));
    expect(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, values: { [criteria.practico]: "5" } }, "u1")).toMatchObject({
      ok: false,
      errors: { reason: expect.any(String) },
    });
    // Not Submitted is a first grade too.
    ok(await saveGradeRow(ctx, activityId, rows.carla, { ...blank, notSubmitted: true }, "u1"));
    expect(await saveGradeRow(ctx, activityId, rows.carla, blank, "u1")).toMatchObject({ ok: false });
    const sheet = await getGradingSheet(ctx, activityId);
    expect(sheet.rows.find((r) => r.enrollmentId === rows.bruno)!.grade).toEqual({ state: "graded", fixed: "3.00" });
    expect(sheet.rows.find((r) => r.enrollmentId === rows.carla)!.grade).toMatchObject({ state: "graded", reason: "not-submitted" });
    // Each first grade after publishing is in History, with no reason and nothing before it.
    const entries = await listSectionHistory(ctx);
    expect(entries.map((e) => [e.kind, e.enrollmentId, e.reason, (e.details as { before: unknown }).before])).toEqual([
      ["first-grade", rows.carla, null, null],
      ["first-grade", rows.bruno, null, null],
    ]);
  });
});

describe("Exempt («No cuenta»)", () => {
  /** A second activity in the same group, so the first one can stop counting for a student. */
  async function sibling() {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const id = ok(await plan.addActivity(ctx, { categoryId: c1.categories[0].id, name: "Parcial 1", briefUrl: "" })).id;
    const only = ok(await plan.addCriterion(ctx, id, { name: "Único", weight: "100", kind: "scale", maxPoints: "" })).id;
    return { id, only };
  }
  const rowOf = async (id: string) => (await getGradingSheet(ctx, activityId)).rows.find((r) => r.enrollmentId === id)!;

  it("takes the activity out of the student's group average, and keeps the criteria for when the mark is removed", async () => {
    const other = await sibling();
    ok(await saveGradeRow(ctx, other.id, rows.ana, { ...blank, values: { [other.only]: "4" } }, "u1"));
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "2" } }, "u1"));
    // Like Not Submitted, the mark leaves the criteria as they are: values sent with it are not saved.
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "x" }, exempt: true }, "u1"));
    expect(await rowOf(rows.ana)).toMatchObject({ exempt: true, grade: { state: "exempt" } });

    // The group averages only Parcial 1 for Ana: 4.00, and Parciales is the whole plan.
    const book = await getGradebook(ctx);
    const ana = book.rows.find((r) => r.enrollmentId === rows.ana)!;
    expect(ana.exempt).toEqual([activityId]);
    expect(ana.activities[activityId]).toBeNull();
    expect(ana.final).toEqual({ grade: "4.00", complete: true });

    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, exempt: false }, "u1"));
    // Práctico 2 → 2 · 0.75 = 1.50; Teórico empty counts as 0.
    expect((await rowOf(rows.ana)).grade).toEqual({ state: "graded", fixed: "1.50" });
  });

  it("is only for activities in a group, and leaves at least one that counts", async () => {
    // Parcial 2 is the only activity of Parciales.
    expect(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, exempt: true }, "u1")).toEqual({
      ok: false,
      errors: { row: "Al menos una actividad del grupo debe contar para el promedio de este estudiante." },
    });
    const [c1] = (await plan.getPlan(ctx)).periods;
    const single = ok(await plan.addStandaloneActivity(ctx, { periodId: c1.id, name: "Quiz", weight: "0" })).id;
    expect(await saveGradeRow(ctx, single, rows.ana, { ...blank, exempt: true }, "u1")).toEqual({
      ok: false,
      errors: { row: "Solo una actividad de un grupo puede quedar por fuera del promedio." },
    });
    const other = await sibling();
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, exempt: true }, "u1"));
    expect(await saveGradeRow(ctx, other.id, rows.ana, { ...blank, exempt: true }, "u1")).toMatchObject({ ok: false });
    // Another student's marks do not count against Bruno.
    ok(await saveGradeRow(ctx, other.id, rows.bruno, { ...blank, exempt: true }, "u1"));
  });

  it("is not Pending when publishing, and the student sees it does not count", async () => {
    await sibling();
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, exempt: true }, "u1"));
    expect(await publishActivity(ctx, activityId, "u1")).toEqual({ ok: true, pending: 2 });
    const mine = await getMyGrades({ db, actor: nobody, person: { email: "ana@example.edu", emailVerified: true }, sectionId: ctx.sectionId });
    expect(mine.activities[0].grade).toEqual({ state: "exempt" });
    expect(mine.activities[0].criteria.map((c) => c.shown)).toEqual(["—", "—"]);
  });

  it("after publishing, is a first grade for a Pending student and an Amendment otherwise", async () => {
    await sibling();
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, values: { [criteria.practico]: "3" } }, "u1"));
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, activityId));

    // Bruno was Pending: marking him needs no reason, but History records it.
    ok(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, exempt: true }, "u1"));
    // Ana had a grade: it needs a reason.
    expect(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, exempt: true }, "u1")).toMatchObject({ ok: false, errors: { reason: expect.any(String) } });
    ok(await saveGradeRow(ctx, activityId, rows.ana, { ...blank, exempt: true, reason: "Incapacidad médica" }, "u1"));
    // Taking the mark off a published row is a change too.
    expect(await saveGradeRow(ctx, activityId, rows.bruno, { ...blank, values: { [criteria.practico]: "4" } }, "u1")).toMatchObject({
      ok: false,
      errors: { reason: expect.any(String) },
    });

    const entries = await listSectionHistory(ctx);
    expect(entries.map((e) => [e.kind, e.enrollmentId])).toEqual([
      ["amendment", rows.ana],
      ["first-grade", rows.bruno],
    ]);
    expect(entries[0].details).toMatchObject({ before: { grade: "2.25" }, after: { grade: null, exempt: true } });
  });
});

async function theirActivity() {
  const [c1] = (await plan.getPlan(otherCtx)).periods;
  const cat = ok(await plan.addCategory(otherCtx, { periodId: c1.id, name: "X", weight: "100" }));
  const act = ok(await plan.addActivity(otherCtx, { categoryId: cat.id, name: "Y", briefUrl: "" }));
  ok(await plan.addCriterion(otherCtx, act.id, { name: "Z", weight: "100", kind: "scale", maxPoints: "" }));
  return act.id;
}
