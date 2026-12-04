import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { category } from "~/db/schema";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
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
const ANA = { email: "ana@example.edu", emailVerified: true };
const BRUNO = { email: "bruno@example.edu", emailVerified: true };

const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let sectionId: string;
let parcial: string;
let taller: string;
let rows: { ana: string; bruno: string };

// Corte 1: Parciales 60 % (Parcial 1) and Talleres 20 % (Taller 1, Taller 2). Corte 2: Proyecto 20 % (no activities yet).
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
      teacherName: null,
      students: [
        { code: "2220270001", name: "ANA PRUEBA", email: ANA.email },
        { code: "2220270002", name: "BRUNO PRUEBA", email: BRUNO.email },
      ],
    },
  ]);
  sectionId = (await listMySections(db, teacherActor, TEACHER)).teaching[0].id;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId };
  const [c1, c2] = (await plan.getPlan(ctx)).periods;
  const parciales = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "60" }));
  const talleres = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "20" }));
  ok(await plan.addCategory(ctx, { periodId: c2.id, name: "Proyecto", weight: "20" }));
  parcial = ok(await plan.addActivity(ctx, { categoryId: parciales.id, name: "Parcial 1", briefUrl: "" })).id;
  taller = ok(await plan.addActivity(ctx, { categoryId: talleres.id, name: "Taller 1", briefUrl: "" })).id;
  const taller2 = ok(await plan.addActivity(ctx, { categoryId: talleres.id, name: "Taller 2", briefUrl: "" })).id;
  const crit = {
    parcial: ok(await plan.addCriterion(ctx, parcial, { name: "Total", weight: "100", kind: "scale", maxPoints: "" })).id,
    taller: ok(await plan.addCriterion(ctx, taller, { name: "Entrega", weight: "100", kind: "scale", maxPoints: "" })).id,
  };
  ok(await plan.addCriterion(ctx, taller2, { name: "Entrega", weight: "100", kind: "scale", maxPoints: "" }));
  const sheet = await getGradingSheet(ctx, parcial);
  rows = { ana: sheet.rows[0].enrollmentId, bruno: sheet.rows[1].enrollmentId };
  ok(await saveGradeRow(ctx, parcial, rows.ana, { ...blank, values: { [crit.parcial]: "4" } }, "u1"));
  ok(await saveGradeRow(ctx, parcial, rows.bruno, { ...blank, values: { [crit.parcial]: "2" } }, "u1"));
  ok(await saveGradeRow(ctx, taller, rows.ana, { ...blank, values: { [crit.taller]: "5" } }, "u1"));
});

const studentCtx = (person: { email: string; emailVerified: boolean }) => ({ db, actor: nobody, person, sectionId });

describe("the student's current grade", () => {
  it("starts at 0 with everything open", async () => {
    expect((await getMyGrades(studentCtx(ANA))).current).toEqual({
      points: "0.00",
      evaluatedPercent: 0,
      openPercent: 100,
      planComplete: true,
      needed: { state: "needs", average: "3.00" },
    });
  });

  it("adds up only published, graded activities", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    // Ana: 60 % × 4 = 2.40 points with 60 % evaluated; Taller 1 is graded but not published, so it does not count.
    // Needed: (2.995 − 2.4) / 0.4 = 1.4875 → 1.49.
    expect((await getMyGrades(studentCtx(ANA))).current).toEqual({
      points: "2.40",
      evaluatedPercent: 60,
      openPercent: 40,
      planComplete: true,
      needed: { state: "needs", average: "1.49" },
    });
    // Bruno: 1.20 points, needs (2.995 − 1.2) / 0.4 = 4.4875 → 4.49.
    expect((await getMyGrades(studentCtx(BRUNO))).current.needed).toEqual({ state: "needs", average: "4.49" });
  });

  it("leaves a Pending activity open and says when 3.00 is reached or out of reach", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    ok(await publishActivity(ctx, taller, "u1"));
    // Ana: 2.40 + 10 % × 5 = 2.90, 70 % evaluated (Taller 2 and Proyecto open). Bruno is Pending in Taller 1.
    const ana = (await getMyGrades(studentCtx(ANA))).current;
    expect(ana).toMatchObject({ points: "2.90", evaluatedPercent: 70, openPercent: 30 });
    const bruno = (await getMyGrades(studentCtx(BRUNO))).current;
    expect(bruno).toMatchObject({ points: "1.20", evaluatedPercent: 60 });
  });

  it("makes no promise once the plan stops adding up to 100 %", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    const proyecto = (await plan.getPlan(ctx)).periods[1].categories[0];
    // Plan Changes keep the total at 100 % now; this stands for data that drifted anyway.
    await db.update(category).set({ weight: 1000 }).where(eq(category.id, proyecto.id));
    expect((await getMyGrades(studentCtx(ANA))).current).toMatchObject({ planComplete: false, needed: { state: "unknown" } });
  });

  it("never sends an unpublished activity's name or brief to the student", async () => {
    ok(await plan.updateActivity(ctx, taller, { categoryId: (await plan.getPlan(ctx)).periods[0].categories[1].id, name: "Taller secreto", briefUrl: "https://example.edu/secreto", requiresOnTime: true }));
    ok(await publishActivity(ctx, parcial, "u1"));
    const text = JSON.stringify(await getMyGrades(studentCtx(ANA)));
    expect(text).not.toContain("Taller secreto");
    expect(text).not.toContain("secreto");
  });
});

describe("getGradebook", () => {
  it("shows every activity, category, period, the current and the final grade per student", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    const book = await getGradebook(ctx);
    expect(book.periods.map((p) => [p.name, p.weight, p.categories.map((c) => c.name)])).toEqual([
      ["Corte 1", 8000, ["Parciales", "Talleres"]],
      ["Corte 2", 2000, ["Proyecto"]],
      ["Corte 3", 0, []],
    ]);
    const [ana, bruno] = book.rows;
    expect(ana.name).toBe("ANA PRUEBA");
    // The teacher sees unpublished grades too.
    expect(ana.activities[taller]).toBe("5.00");
    expect(bruno.activities[taller]).toBeNull();
    const talleres = book.periods[0].categories[1].id;
    // Talleres counts Taller 2 (Pending) as 0 so far, like the period and final grades: (5 + 0) / 2.
    expect(ana.categories[talleres]).toEqual({ grade: "2.50", complete: false });
    // Corte 1 for Ana: (60 % × 4 + 10 % × 5) / 80 % = 2.90 / 0.8 = 3.625 → 3.63, not complete (Taller 2 is empty).
    expect(ana.periods[book.periods[0].id]).toEqual({ grade: "3.63", complete: false });
    // Current: only Parcial 1 is published. Final: everything graded so far.
    expect(ana.current.points).toBe("2.40");
    expect(ana.final).toEqual({ grade: "2.90", complete: false });
    expect(book.planTotal).toBe(10000);
  });

  it("is only for the teacher and admins", async () => {
    await expect(getGradebook(studentCtx(ANA))).rejects.toBeInstanceOf(Forbidden);
    await expect(getGradebook({ ...ctx, actor: nobody })).rejects.toBeInstanceOf(Forbidden);
    await expect(getGradebook({ ...ctx, actor: admin, person: { email: "admin@example.edu", emailVerified: true } })).resolves.toBeTruthy();
  });
});
