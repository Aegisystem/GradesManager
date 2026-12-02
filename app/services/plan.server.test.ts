import { beforeEach, describe, expect, it } from "vitest";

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

  it("lets an admin edit any plan", async () => {
    const adminCtx = { ...ctx, actor: admin, person: { email: "admin@example.edu", emailVerified: true } };
    ok(await plan.addPeriod(adminCtx, { name: "Corte 4" }));
    expect((await plan.getPlan(ctx)).periods).toHaveLength(4);
  });
});
