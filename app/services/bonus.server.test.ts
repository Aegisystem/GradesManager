import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { addBonus, parseBonus, removeBonus } from "./bonus.server";
import { CLOSED_ERROR, closeSection } from "./closing.server";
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
const ANA = { email: "ana@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let act: string;
let row: string;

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
      students: [{ code: "2220270001", name: "ANA PRUEBA", email: ANA.email }],
    },
  ]);
  const sectionId = (await listMySections(db, teacherActor, TEACHER)).teaching[0].id;
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId };
  const [c1] = (await plan.getPlan(ctx)).periods;
  const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Parciales", weight: "100" })).id;
  act = ok(await plan.addActivity(ctx, { categoryId: cat, name: "Parcial 1", briefUrl: "" })).id;
  const crit = ok(await plan.addCriterion(ctx, act, { name: "Total", weight: "100", kind: "scale", maxPoints: "" })).id;
  row = (await getGradingSheet(ctx, act)).rows[0].enrollmentId;
  ok(await saveGradeRow(ctx, act, row, { values: { [crit]: "4,8" }, late: false, notSubmitted: false, feedback: "" }, "u1"));
});

describe("bonus points", () => {
  it("need an amount and a reason", async () => {
    expect(parseBonus("0,3")).toEqual({ ok: true, value: 300 });
    expect(parseBonus("0,017")).toEqual({ ok: true, value: 17 });
    expect(parseBonus("0,0001")).toMatchObject({ ok: false });
    expect(await addBonus(ctx, row, { amount: "", reason: "Exposición" }, "u1")).toMatchObject({ ok: false, field: "amount" });
    expect(await addBonus(ctx, row, { amount: "0,3", reason: "" }, "u1")).toMatchObject({ ok: false, field: "reason" });
    expect(await addBonus(ctx, row, { amount: "6", reason: "Exposición" }, "u1")).toMatchObject({ ok: false, field: "amount" });
  });

  it("add to the final grade, never above 5.0, and the student sees each with its reason", async () => {
    ok(await addBonus(ctx, row, { amount: "0,1", reason: "Participación en clase" }, "u1"));
    ok(await addBonus(ctx, row, { amount: "0.3", reason: "Mejor proyecto del grupo" }, "u1"));
    const [ana] = (await getGradebook(ctx)).rows;
    // 4.80 + 0.40 would be 5.20: capped at 5.00.
    expect(ana).toMatchObject({ bonus: 400, final: { grade: "5.00" } });
    ok(await publishActivity(ctx, act, "u1"));
    const mine = await getMyGrades({ db, actor: nobody, person: ANA, sectionId: ctx.sectionId });
    expect(mine.bonus.map((b) => [b.amount, b.reason])).toEqual([
      [100, "Participación en clase"],
      [300, "Mejor proyecto del grupo"],
    ]);
    expect(mine.current.points).toBe("5.00");
  });

  it("go to History when added or removed after publishing", async () => {
    ok(await addBonus(ctx, row, { amount: "0,2", reason: "Antes de publicar" }, "u1"));
    expect(await listSectionHistory(ctx)).toEqual([]);
    ok(await publishActivity(ctx, act, "u1"));
    ok(await addBonus(ctx, row, { amount: "0,1", reason: "Monitoría voluntaria" }, "u1"));
    const before = (await getGradebook(ctx)).rows[0].bonus;
    expect(before).toBe(300);
    const added = (await getMyGrades({ db, actor: nobody, person: ANA, sectionId: ctx.sectionId })).bonus[1];
    ok(await removeBonus(ctx, added.id, "u1"));
    expect(await removeBonus(ctx, added.id, "u1")).toMatchObject({ ok: false });
    expect((await getGradebook(ctx)).rows[0].bonus).toBe(200);
    const kinds = (await listSectionHistory(ctx)).map((e) => [e.kind, (e.details as { action?: string }).action]);
    expect(kinds).toEqual([
      ["bonus", "removed"],
      ["bonus", "added"],
      ["publication", undefined],
    ]);
  });

  it("are for the teacher only, and never in a closed section", async () => {
    await expect(addBonus({ ...ctx, actor: nobody, person: ANA }, row, { amount: "1", reason: "Yo misma" }, "u9")).rejects.toBeInstanceOf(Forbidden);
    ok(await closeSection(ctx, "u1"));
    expect(await addBonus(ctx, row, { amount: "0,1", reason: "Participación" }, "u1")).toMatchObject({ ok: false, error: CLOSED_ERROR });
  });
});
