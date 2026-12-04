import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import { listSectionHistory } from "./history.server";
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
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let sectionId: string;
let cats: { parciales: string; talleres: string };
let parcial: string;
let crit: { a: string; b: string };
let rows: { ana: string; bruno: string };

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
  const [c1] = (await plan.getPlan(ctx)).periods;
  cats = {
    parciales: ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "70" })).id,
    talleres: ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "30" })).id,
  };
  parcial = ok(await plan.addActivity(ctx, { categoryId: cats.parciales, name: "Parcial 1", briefUrl: "" })).id;
  crit = {
    a: ok(await plan.addCriterion(ctx, parcial, { name: "Teoría", weight: "50", kind: "scale", maxPoints: "" })).id,
    b: ok(await plan.addCriterion(ctx, parcial, { name: "Práctica", weight: "50", kind: "scale", maxPoints: "" })).id,
  };
  const sheet = await getGradingSheet(ctx, parcial);
  rows = { ana: sheet.rows[0].enrollmentId, bruno: sheet.rows[1].enrollmentId };
  ok(await saveGradeRow(ctx, parcial, rows.ana, { ...blank, values: { [crit.a]: "4", [crit.b]: "2" } }, "u1"));
});

const studentCtx = (person: { email: string; emailVerified: boolean }) => ({ db, actor: nobody, person, sectionId });

describe("plan changes", () => {
  it("are free edits before anything is published, with nothing recorded", async () => {
    ok(await plan.reweightPlan(ctx, { [cats.parciales]: "60", [cats.talleres]: "40" }, "", "u1"));
    ok(await plan.updateCategory(ctx, cats.talleres, { periodId: (await plan.getPlan(ctx)).periods[0].id, name: "Talleres", weight: "40" }));
    expect(await listSectionHistory(ctx)).toEqual([]);
  });

  it("after publishing need all weights at once, adding up to 100 %, and a reason, and go to History", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    const [c1] = (await plan.getPlan(ctx)).periods;
    // One weight at a time is no longer allowed: it would leave the plan off 100 %.
    expect(await plan.updateCategory(ctx, cats.talleres, { periodId: c1.id, name: "Talleres", weight: "40" })).toMatchObject({ ok: false, field: "weight" });
    expect(await plan.addCategory(ctx, { periodId: c1.id, name: "Quices", weight: "10" })).toMatchObject({ ok: false, field: "weight" });
    ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Quices", weight: "0" }));

    const weights = { [cats.parciales]: "60", [cats.talleres]: "30" };
    expect(await plan.reweightPlan(ctx, weights, "Ajuste", "u1")).toMatchObject({ ok: false, error: expect.stringContaining("90") });
    const quices = (await plan.getPlan(ctx)).periods[0].categories.find((c) => c.name === "Quices")!.id;
    const full = { ...weights, [quices]: "10" };
    expect(await plan.reweightPlan(ctx, full, "", "u1")).toMatchObject({ ok: false, field: "reason" });
    ok(await plan.reweightPlan(ctx, full, "Agregamos quices semanales", "u-docente"));

    const [entry] = await listSectionHistory(ctx);
    expect(entry).toMatchObject({ kind: "plan-change", enrollmentId: null, reason: "Agregamos quices semanales" });
    expect(entry.details).toEqual({
      type: "weights",
      scope: "plan",
      changes: [
        { name: "Parciales", before: 7000, after: 6000 },
        { name: "Quices", before: 0, after: 1000 },
      ],
    });
  });

  it("chains plan changes: each one claims the plan revision it read, so later ones still apply", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    ok(await plan.reweightPlan(ctx, { [cats.parciales]: "60", [cats.talleres]: "40" }, "Primer ajuste", "u1"));
    ok(await plan.reweightPlan(ctx, { [cats.parciales]: "50", [cats.talleres]: "50" }, "Segundo ajuste", "u1"));
    const weights = (await plan.getPlan(ctx)).periods[0].categories.map((c) => c.weight);
    expect(weights).toEqual([5000, 5000]);
    expect((await listSectionHistory(ctx)).filter((e) => e.kind === "plan-change")).toHaveLength(2);
  });

  it("reweights a published rubric only with a reason", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    expect(await plan.updateCriterion(ctx, crit.a, { name: "Teoría", weight: "60", kind: "scale", maxPoints: "" })).toMatchObject({ ok: false });
    expect(await plan.reweightRubric(ctx, parcial, { [crit.a]: "60", [crit.b]: "40" }, " ", "u1")).toMatchObject({ ok: false, field: "reason" });
    ok(await plan.reweightRubric(ctx, parcial, { [crit.a]: "60", [crit.b]: "40" }, "La práctica fue más corta", "u1"));
    // Ana's grade follows the new rubric: 4 × 0.6 + 2 × 0.4 = 3.20.
    expect((await getGradingSheet(ctx, parcial)).rows[0].grade).toEqual({ state: "graded", fixed: "3.20" });
    expect((await listSectionHistory(ctx))[0]).toMatchObject({
      kind: "plan-change",
      activityId: parcial,
      details: { type: "weights", scope: "rubric", activity: "Parcial 1" },
    });
  });
});

describe("History", () => {
  it("records each publication once", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    expect((await publishActivity(ctx, parcial, "u1")).ok).toBe(false);
    const entries = await listSectionHistory(ctx);
    expect(entries.map((e) => [e.kind, e.details])).toEqual([["publication", { type: "publication", activity: "Parcial 1", pending: 1 }]]);
  });

  it("shows students their own entries and every plan change, never another student's", async () => {
    ok(await publishActivity(ctx, parcial, "u1"));
    ok(await saveGradeRow(ctx, parcial, rows.ana, { ...blank, values: { [crit.a]: "5", [crit.b]: "2" }, reason: "Error de digitación" }, "u1"));
    ok(await saveGradeRow(ctx, parcial, rows.bruno, { ...blank, values: { [crit.a]: "3" } }, "u1"));
    ok(await plan.reweightRubric(ctx, parcial, { [crit.a]: "60", [crit.b]: "40" }, "La práctica fue más corta", "u1"));

    const ana = (await getMyGrades(studentCtx(ANA))).history;
    expect(ana.map((e) => e.kind)).toEqual(["plan-change", "amendment"]);
    const bruno = (await getMyGrades(studentCtx(BRUNO))).history;
    expect(bruno.map((e) => e.kind)).toEqual(["plan-change", "first-grade"]);
    expect(JSON.stringify(bruno)).not.toContain("Error de digitación");
    // Publications are for the teacher's record; students already see what is published.
    expect(JSON.stringify(ana)).not.toContain('"publication"');
  });

  it("is only for the teacher and admins as a whole", async () => {
    await expect(listSectionHistory(studentCtx(ANA))).rejects.toBeInstanceOf(Forbidden);
    await expect(listSectionHistory({ ...ctx, actor: admin, person: { email: "admin@example.edu", emailVerified: true } })).resolves.toEqual([]);
  });
});
