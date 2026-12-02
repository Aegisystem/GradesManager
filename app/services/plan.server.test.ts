import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { activity } from "~/db/schema";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import * as plan from "./plan.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const OTHER = { email: "otro@example.edu", emailVerified: true };

const block = (sectionNumber: string) => ({
  termCode: "2027A",
  subjectCode: "22A57",
  subjectName: "INGENIERIA DE SOFTWARE",
  sectionNumber,
  teacherName: null,
  students: [{ code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" }],
});

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let otherCtx: plan.PlanContext;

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
});

const ok = <T extends { ok: boolean }>(result: T) => {
  expect(result).toMatchObject({ ok: true });
  return result as Extract<T, { ok: true }>;
};

describe("evaluation plan", () => {
  it("starts every section with three grading periods", async () => {
    const p = await plan.getPlan(ctx);
    expect(p.periods.map((g) => g.name)).toEqual(["Corte 1", "Corte 2", "Corte 3"]);
    expect(p.total).toBe(0);
    expect(p.complete).toBe(false);
  });

  it("rebuilds the teacher's 2026B plan and adds up to 100%", async () => {
    const [c1, c2, c3] = (await plan.getPlan(ctx)).periods;
    const talleres = ok(await plan.addCategory(ctx, { periodId: c3.id, name: "Talleres", weight: "20" }));
    for (let i = 1; i <= 14; i++) ok(await plan.addActivity(ctx, { categoryId: talleres.id, name: `Taller ${i}`, briefUrl: "", requiresOnTime: true }));
    for (const [period, name] of [[c1, "Parcial 1"], [c1, "Parcial 2"], [c2, "Avance 1"], [c2, "Parcial 3"], [c3, "Avance 2"]] as const) {
      ok(await plan.addCategory(ctx, { periodId: period.id, name, weight: "10" }));
    }
    ok(await plan.addCategory(ctx, { periodId: c3.id, name: "Parcial 4", weight: "10" }));
    ok(await plan.addCategory(ctx, { periodId: c3.id, name: "Sustentación", weight: "20" }));

    const p = await plan.getPlan(ctx);
    expect(p.total).toBe(10000);
    expect(p.complete).toBe(true);
    expect(p.periods.map((g) => g.weight)).toEqual([2000, 2000, 6000]);
    expect(p.periods[2].categories.find((c) => c.name === "Talleres")!.activities).toHaveLength(14);
  });

  it("builds a rubric with a points criterion and a 0–5 criterion that add up to 100%", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parcial 2", weight: "10" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Parcial 2", briefUrl: "https://example.edu/p2", requiresOnTime: false }));
    ok(await plan.addCriterion(ctx, act.id, { name: "Teórico", weight: "25", kind: "points", maxPoints: "10" }));
    ok(await plan.addCriterion(ctx, act.id, { name: "Práctico", weight: "75", kind: "scale", maxPoints: "" }));
    const a = (await plan.getPlan(ctx)).periods[0].categories[0].activities[0];
    expect(a).toMatchObject({ briefUrl: "https://example.edu/p2", requiresOnTime: false, rubricTotal: 10000, rubricComplete: true });
    expect(a.criteria.map((c) => [c.name, c.kind, c.maxPoints])).toEqual([
      ["Teórico", "points", 1000],
      ["Práctico", "scale", null],
    ]);
  });

  it("requires on-time delivery by default", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "20" }));
    ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Taller 1", briefUrl: "" }));
    expect((await plan.getPlan(ctx)).periods[0].categories[0].activities[0].requiresOnTime).toBe(true);
  });

  it("adds, renames and removes grading periods, but not one that has categories", async () => {
    ok(await plan.addPeriod(ctx, { name: "Corte 4" }));
    let p = await plan.getPlan(ctx);
    expect(p.periods).toHaveLength(4);
    ok(await plan.updatePeriod(ctx, p.periods[3].id, { name: "Final", reportsOn: "2027-06-10" }));
    ok(await plan.addCategory(ctx, { periodId: p.periods[0].id, name: "Parcial", weight: "10" }));
    expect((await plan.deletePeriod(ctx, p.periods[0].id)).ok).toBe(false);
    ok(await plan.deletePeriod(ctx, p.periods[3].id));
    p = await plan.getPlan(ctx);
    expect(p.periods.map((g) => g.name)).toEqual(["Corte 1", "Corte 2", "Corte 3"]);
  });

  it("does not delete a category that still has activities", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "20" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Taller 1", briefUrl: "" }));
    expect((await plan.deleteCategory(ctx, cat.id)).ok).toBe(false);
    ok(await plan.deleteActivity(ctx, act.id));
    ok(await plan.deleteCategory(ctx, cat.id));
  });

  it("rejects invalid weights and links with a message", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    expect(await plan.addCategory(ctx, { periodId: c1.id, name: "X", weight: "120" })).toMatchObject({ ok: false, field: "weight" });
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "X", weight: "10" }));
    expect(await plan.addActivity(ctx, { categoryId: cat.id, name: "A", briefUrl: "javascript:alert(1)" })).toMatchObject({ ok: false, field: "briefUrl" });
  });

  it("never touches another section's plan through a foreign id", async () => {
    const [theirPeriod] = (await plan.getPlan(otherCtx)).periods;
    const theirCat = ok(await plan.addCategory(otherCtx, { periodId: theirPeriod.id, name: "Suyo", weight: "10" }));
    const theirAct = ok(await plan.addActivity(otherCtx, { categoryId: theirCat.id, name: "Suya", briefUrl: "" }));
    // My section id, their entity ids.
    expect((await plan.addCategory(ctx, { periodId: theirPeriod.id, name: "Intruso", weight: "10" })).ok).toBe(false);
    expect((await plan.updateCategory(ctx, theirCat.id, { periodId: theirPeriod.id, name: "Cambiado", weight: "50" })).ok).toBe(false);
    expect((await plan.deleteActivity(ctx, theirAct.id)).ok).toBe(false);
    expect((await plan.addCriterion(ctx, theirAct.id, { name: "C", weight: "100", kind: "scale", maxPoints: "" })).ok).toBe(false);
    const after = (await plan.getPlan(otherCtx)).periods[0].categories[0];
    expect(after).toMatchObject({ name: "Suyo", weight: 1000 });
    expect(after.activities).toHaveLength(1);
  });

  it("is forbidden to students, other teachers and deactivated teachers", async () => {
    for (const forbidden of [
      { ...ctx, actor: nobody, person: { email: "ana@example.edu", emailVerified: true } },
      { ...ctx, person: OTHER },
      { ...ctx, actor: nobody },
    ]) {
      await expect(plan.getPlan(forbidden)).rejects.toBeInstanceOf(Forbidden);
      await expect(plan.addPeriod(forbidden, { name: "X" })).rejects.toBeInstanceOf(Forbidden);
    }
  });

  it("never moves my category or activity into another section", async () => {
    const [mine] = (await plan.getPlan(ctx)).periods;
    const [theirs] = (await plan.getPlan(otherCtx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: mine.id, name: "Mío", weight: "10" }));
    const theirCat = ok(await plan.addCategory(otherCtx, { periodId: theirs.id, name: "Suyo", weight: "10" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Mía", briefUrl: "" }));
    expect(await plan.updateCategory(ctx, cat.id, { periodId: theirs.id, name: "Mío", weight: "10" })).toMatchObject({ ok: false, field: "periodId" });
    expect(await plan.updateActivity(ctx, act.id, { categoryId: theirCat.id, name: "Mía", briefUrl: "" })).toMatchObject({ ok: false, field: "categoryId" });
  });

  it("refuses foreign ids for periods and criteria too", async () => {
    const [theirPeriod] = (await plan.getPlan(otherCtx)).periods;
    const theirCat = ok(await plan.addCategory(otherCtx, { periodId: theirPeriod.id, name: "S", weight: "10" }));
    const theirAct = ok(await plan.addActivity(otherCtx, { categoryId: theirCat.id, name: "S", briefUrl: "" }));
    const theirCrit = ok(await plan.addCriterion(otherCtx, theirAct.id, { name: "C", weight: "100", kind: "scale", maxPoints: "" }));
    expect((await plan.updatePeriod(ctx, theirPeriod.id, { name: "X", reportsOn: "" })).ok).toBe(false);
    expect((await plan.deletePeriod(ctx, theirPeriod.id)).ok).toBe(false);
    expect((await plan.updateCriterion(ctx, theirCrit.id, { name: "X", weight: "50", kind: "scale", maxPoints: "" })).ok).toBe(false);
    expect((await plan.deleteCriterion(ctx, theirCrit.id)).ok).toBe(false);
  });

  it("binds a criterion to the activity it is edited from", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Talleres", weight: "20" }));
    const a = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "A", briefUrl: "" }));
    const b = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "B", briefUrl: "" }));
    const crit = ok(await plan.addCriterion(ctx, a.id, { name: "C", weight: "100", kind: "scale", maxPoints: "" }));
    expect((await plan.deleteCriterion(ctx, crit.id, b.id)).ok).toBe(false);
    ok(await plan.deleteCriterion(ctx, crit.id, a.id));
  });

  it("keeps at least one grading period", async () => {
    const periods = (await plan.getPlan(ctx)).periods;
    ok(await plan.deletePeriod(ctx, periods[0].id));
    ok(await plan.deletePeriod(ctx, periods[1].id));
    expect(await plan.deletePeriod(ctx, periods[2].id)).toMatchObject({ ok: false });
  });

  it("clears the points total when a criterion switches to 0–5", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "P", weight: "10" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "P", briefUrl: "" }));
    const crit = ok(await plan.addCriterion(ctx, act.id, { name: "T", weight: "100", kind: "points", maxPoints: "20" }));
    ok(await plan.updateCriterion(ctx, crit.id, { name: "T", weight: "100", kind: "scale", maxPoints: "20" }));
    expect((await plan.getPlan(ctx)).periods[0].categories[0].activities[0].criteria[0].maxPoints).toBeNull();
  });

  it("flags incomplete rubrics, plans over 100% and says when an activity is ready to publish", async () => {
    const [c1] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Todo", weight: "100" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Única", briefUrl: "" }));
    ok(await plan.addCriterion(ctx, act.id, { name: "C1", weight: "60", kind: "scale", maxPoints: "" }));
    let p = await plan.getPlan(ctx);
    let a = p.periods[0].categories[0].activities[0];
    expect([p.complete, a.rubricComplete, a.readyToPublish]).toEqual([true, false, false]);
    ok(await plan.addCriterion(ctx, act.id, { name: "C2", weight: "40", kind: "scale", maxPoints: "" }));
    a = (await plan.getPlan(ctx)).periods[0].categories[0].activities[0];
    expect(a.readyToPublish).toBe(true);
    ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Extra", weight: "10" }));
    p = await plan.getPlan(ctx);
    expect([p.total, p.complete, p.periods[0].categories[0].activities[0].readyToPublish]).toEqual([11000, false, false]);
  });

  it("refuses rubric, weight and category changes once an activity is published", async () => {
    const [c1, c2] = (await plan.getPlan(ctx)).periods;
    const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parcial", weight: "10" }));
    const other = ok(await plan.addCategory(ctx, { periodId: c2.id, name: "Otro", weight: "10" }));
    const act = ok(await plan.addActivity(ctx, { categoryId: cat.id, name: "Parcial", briefUrl: "" }));
    const crit = ok(await plan.addCriterion(ctx, act.id, { name: "C", weight: "100", kind: "scale", maxPoints: "" }));
    await db.update(activity).set({ publishedAt: new Date() }).where(eq(activity.id, act.id));
    expect((await plan.addCriterion(ctx, act.id, { name: "D", weight: "10", kind: "scale", maxPoints: "" })).ok).toBe(false);
    expect((await plan.updateCriterion(ctx, crit.id, { name: "C", weight: "50", kind: "scale", maxPoints: "" })).ok).toBe(false);
    expect((await plan.deleteCriterion(ctx, crit.id)).ok).toBe(false);
    expect((await plan.updateCategory(ctx, cat.id, { periodId: c1.id, name: "Parcial", weight: "20" })).ok).toBe(false);
    expect((await plan.updateActivity(ctx, act.id, { categoryId: other.id, name: "Parcial", briefUrl: "" })).ok).toBe(false);
    expect((await plan.updateActivity(ctx, act.id, { categoryId: cat.id, name: "Parcial", briefUrl: "", requiresOnTime: false })).ok).toBe(false);
    // The name and brief link do not change grades and stay editable.
    ok(await plan.updateActivity(ctx, act.id, { categoryId: cat.id, name: "Parcial 1", briefUrl: "https://example.edu/p1" }));
    ok(await plan.updateCategory(ctx, cat.id, { periodId: c1.id, name: "Parciales", weight: "10" }));
  });

  it("survives two grading periods added at the same instant", async () => {
    const [a, b] = await Promise.all([plan.addPeriod(ctx, { name: "Corte 4" }), plan.addPeriod(ctx, { name: "Corte 5" })]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect((await plan.getPlan(ctx)).periods).toHaveLength(5);
  });

  it("answers Forbidden for a section that does not exist", async () => {
    const adminCtx = { ...ctx, actor: admin, sectionId: "no-existe" };
    await expect(plan.getPlan(adminCtx)).rejects.toBeInstanceOf(Forbidden);
  });

  it("lets an admin edit any plan", async () => {
    const adminCtx = { ...ctx, actor: admin, person: { email: "admin@example.edu", emailVerified: true } };
    ok(await plan.addPeriod(adminCtx, { name: "Corte 4" }));
    expect((await plan.getPlan(ctx)).periods).toHaveLength(4);
  });
});
