import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "drizzle-orm";

import { activity, enrollment } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import * as plan from "./plan.server";
import { getMyGrades, publishActivity } from "./publishing.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const ANA = { email: "ana@example.edu", emailVerified: true };
const BRUNO = { email: "bruno@example.edu", emailVerified: true };

const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let sectionId: string;
let parcial: string;
let taller: string;
let crit: { teorico: string; practico: string; tallerCrit: string };
let rows: Record<string, string>;
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    {
      termCode: "2027A",
      subjectCode: "22A57",
      subjectName: "INGENIERIA DE SOFTWARE",
      sectionNumber: "01",
      teacherName: "DOCENTE DE PRUEBA",
      students: [
        { code: "2220270001", name: "ANA PRUEBA", email: ANA.email },
        { code: "2220270002", name: "BRUNO PRUEBA", email: BRUNO.email },
      ],
    },
  ]);
  sectionId = (await listMySections(db, teacherActor, TEACHER)).teaching[0].id;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId };
  const [c1] = (await plan.getPlan(ctx)).periods;
  const parciales = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "80" }));
  const talleres = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "20" }));
  parcial = ok(await plan.addActivity(ctx, { categoryId: parciales.id, name: "Parcial 1", briefUrl: "https://example.edu/p1" })).id;
  taller = ok(await plan.addActivity(ctx, { categoryId: talleres.id, name: "Taller 1", briefUrl: "" })).id;
  crit = {
    teorico: ok(await plan.addCriterion(ctx, parcial, { name: "Teórico", weight: "25", kind: "points", maxPoints: "10" })).id,
    practico: ok(await plan.addCriterion(ctx, parcial, { name: "Práctico", weight: "75", kind: "scale", maxPoints: "" })).id,
    tallerCrit: ok(await plan.addCriterion(ctx, taller, { name: "Entrega", weight: "100", kind: "scale", maxPoints: "" })).id,
  };
  const sheet = await getGradingSheet(ctx, parcial);
  rows = Object.fromEntries(sheet.rows.map((r) => [r.code, r.enrollmentId]));
  ok(await saveGradeRow(ctx, parcial, rows["2220270001"], { ...blank, values: { [crit.teorico]: "8", [crit.practico]: "4" }, feedback: "Buen análisis." }, "u1"));
  ok(await saveGradeRow(ctx, parcial, rows["2220270002"], { ...blank, values: { [crit.practico]: "3" } }, "u1"));
  ok(await saveGradeRow(ctx, taller, rows["2220270001"], { ...blank, values: { [crit.tallerCrit]: "5" } }, "u1"));
});

const studentCtx = (person: { email: string; emailVerified: boolean }) => ({ db, actor: nobody, person, sectionId });

describe("publishActivity", () => {
  it("publishes once, reporting how many students were still Pending", async () => {
    const result = await publishActivity(ctx, taller, "u1");
    expect(result).toEqual({ ok: true, pending: 1 });
    expect((await getGradingSheet(ctx, taller)).activity.published).toBe(true);
    expect((await publishActivity(ctx, taller, "u1")).ok).toBe(false);
  });

  it("refuses to publish while the plan or the rubric does not add up to 100%", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Extra", weight: "10" }));
    expect(await publishActivity(ctx, parcial, "u1")).toMatchObject({ ok: false });
  });

  it("lets the grading sheet tell whether the plan is complete and who may publish", async () => {
    expect(await plan.isPlanComplete(db, sectionId)).toBe(true);
    expect((await getGradingSheet(ctx, parcial)).mayPublish).toBe(true);
    const [c1] = (await plan.getPlan(ctx)).periods;
    ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Extra", weight: "10" }));
    expect(await plan.isPlanComplete(db, sectionId)).toBe(false);
  });

  it("refuses an incomplete rubric and leaves the activity unpublished", async () => {
    ok(await plan.updateCriterion(ctx, crit.practico, { name: "Práctico", weight: "50", kind: "scale", maxPoints: "" }));
    expect(await publishActivity(ctx, parcial, "u1")).toMatchObject({ ok: false, error: expect.stringContaining("rúbrica") });
    const [row] = await db.select({ publishedAt: activity.publishedAt }).from(activity).where(eq(activity.id, parcial));
    expect(row.publishedAt).toBeNull();
  });

  it("records who published", async () => {
    ok(await publishActivity(ctx, taller, "u-docente"));
    const [row] = await db.select({ publishedBy: activity.publishedBy }).from(activity).where(eq(activity.id, taller));
    expect(row.publishedBy).toBe("u-docente");
  });

  it("lets an admin publish", async () => {
    ok(await publishActivity({ db, actor: admin, person: { email: "admin@example.edu", emailVerified: true }, sectionId }, taller, "u-admin"));
  });

  it("is forbidden to students, deactivated teachers and other sections", async () => {
    await expect(publishActivity(studentCtx(ANA), parcial, "u1")).rejects.toBeInstanceOf(Forbidden);
    await expect(publishActivity({ ...ctx, actor: { isAdmin: false, isTeacher: false } }, parcial, "u1")).rejects.toBeInstanceOf(Forbidden);
    // An activity id from this section under another section's URL.
    await inviteTeacher(db, admin, "otro@example.edu");
    await importRoster(db, teacherActor, "otro@example.edu", [
      { termCode: "2027A", subjectCode: "22A57", subjectName: "INGENIERIA DE SOFTWARE", sectionNumber: "02", teacherName: null, students: [] },
    ]);
    const otherSection = (await listMySections(db, teacherActor, { email: "otro@example.edu", emailVerified: true })).teaching[0].id;
    const intruder = { db, actor: teacherActor, person: { email: "otro@example.edu", emailVerified: true }, sectionId: otherSection };
    await expect(publishActivity(intruder, parcial, "u2")).rejects.toBeInstanceOf(Forbidden);
    expect((await getGradingSheet(ctx, parcial)).activity.published).toBe(false);
  });
});

describe("getMyGrades", () => {
  it("shows a student nothing that is not published", async () => {
    const mine = await getMyGrades(studentCtx(ANA));
    expect(mine.activities).toEqual([]);
  });

  it("shows a student their own published grades with breakdown, feedback and brief", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    const mine = await getMyGrades(studentCtx(ANA));
    expect(mine.activities).toHaveLength(1);
    const [a] = mine.activities;
    expect(a).toMatchObject({ name: "Parcial 1", category: "Parciales", briefUrl: "https://example.edu/p1", feedback: "Buen análisis." });
    // 8/10 → 4 · 0.25 + 4 · 0.75 = 4.00
    expect(a.grade).toEqual({ state: "graded", fixed: "4.00" });
    expect(a.criteria.map((c) => [c.name, c.shown])).toEqual([
      ["Teórico", "8 de 10"],
      ["Práctico", "4 de 5"],
    ]);
  });

  it("never includes other students' values", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    const text = JSON.stringify(await getMyGrades(studentCtx(BRUNO)));
    expect(text).not.toContain("Buen análisis.");
    expect(text).not.toContain("4.00");
    expect((await getMyGrades(studentCtx(BRUNO))).activities[0].grade).toEqual({ state: "graded", fixed: "2.25" });
  });

  it("orders activities by grading period, then category, then activity", async () => {
    const [, c2] = (await plan.getPlan(ctx)).periods;
    // Move Parciales to Corte 2: it must now come after Talleres (Corte 1).
    const parciales = (await plan.getPlan(ctx)).periods[0].categories.find((c) => c.name === "Parciales")!;
    ok(await plan.updateCategory(ctx, parciales.id, { periodId: c2.id, name: "Parciales", weight: "80" }));
    ok(await publishActivity(ctx, parcial, "u1"));
    ok(await publishActivity(ctx, taller, "u1"));
    const mine = await getMyGrades(studentCtx(ANA));
    expect(mine.activities.map((a) => [a.period, a.name])).toEqual([
      ["Corte 1", "Taller 1"],
      ["Corte 2", "Parcial 1"],
    ]);
  });

  it("counts an empty criterion as 0 once the activity is graded (ADR 0003)", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    const [a] = (await getMyGrades(studentCtx(BRUNO))).activities;
    expect(a.criteria.map((c) => [c.name, c.shown, c.empty])).toEqual([
      ["Teórico", "0 de 10", true],
      ["Práctico", "3 de 5", false],
    ]);
  });

  it("explains a 0 from a late submission or no submission, and the criteria do not count", async () => {
    ok(await saveGradeRow(ctx, taller, rows["2220270002"], { ...blank, values: { [crit.tallerCrit]: "5" }, late: true }, "u1"));
    ok(await publishActivity(ctx, taller, "u1"));
    const [late] = (await getMyGrades(studentCtx(BRUNO))).activities;
    expect(late.grade).toEqual({ state: "graded", fixed: "0.00", reason: "late" });
    expect(late.criteria.map((c) => c.shown)).toEqual(["No cuenta"]);
  });

  it("keeps read-only access for a withdrawn student", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    await db.update(enrollment).set({ withdrawnAt: new Date() }).where(eq(enrollment.id, rows["2220270001"]));
    const mine = await getMyGrades(studentCtx(ANA));
    expect(mine.withdrawn).toBe(true);
    expect(mine.activities[0].grade).toEqual({ state: "graded", fixed: "4.00" });
  });

  it("shows Pending for a published activity the student has no grade in", async () => {
    ok(await publishActivity(ctx, taller, "u1"));
    expect((await getMyGrades(studentCtx(BRUNO))).activities[0].grade).toEqual({ state: "pending" });
  });

  it("is forbidden to people who are not students of the section", async () => {
    await expect(getMyGrades(studentCtx({ email: "zoe@example.edu", emailVerified: true }))).rejects.toBeInstanceOf(Forbidden);
    await expect(getMyGrades(studentCtx({ ...ANA, emailVerified: false }))).rejects.toBeInstanceOf(Forbidden);
    await expect(getMyGrades(ctx)).rejects.toBeInstanceOf(Forbidden);
  });
});
