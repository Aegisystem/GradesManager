import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { getGradingSheet, saveGradeRow } from "./grading.server";
import * as plan from "./plan.server";
import { publishActivity } from "./publishing.server";
import { getGradebook } from "./section-grades.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let ctx: plan.PlanContext;
let periodId: string;

beforeEach(async () => {
  const db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    {
      termCode: "2027A",
      subjectCode: "22A57",
      subjectName: "INGENIERIA DE SOFTWARE",
      sectionNumber: "01",
      teacherName: null,
      students: [{ code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" }],
    },
  ]);
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId: (await listMySections(db, teacherActor, TEACHER)).teaching[0].id };
  periodId = (await plan.getPlan(ctx)).periods[0].id;
});

const items = async () => (await plan.getPlan(ctx)).periods[0].categories;

describe("standalone activities", () => {
  it("are one plan item with their own weight, graded like any activity", async () => {
    const parcial = ok(await plan.addStandaloneActivity(ctx, { periodId, name: "Parcial 1", weight: "40" })).id;
    const talleres = ok(await plan.addCategory(ctx, { periodId, name: "Talleres", weight: "60" })).id;
    ok(await plan.addActivity(ctx, { categoryId: talleres, name: "Taller 1", briefUrl: "" }));
    const [single, group] = await items();
    expect(single).toMatchObject({ name: "Parcial 1", weight: 4000, kind: "single", activities: [{ id: parcial, name: "Parcial 1" }] });
    expect(group).toMatchObject({ kind: "group" });

    const crit = ok(await plan.addCriterion(ctx, parcial, { name: "Total", weight: "100", kind: "scale", maxPoints: "" })).id;
    const row = (await getGradingSheet(ctx, parcial)).rows[0].enrollmentId;
    ok(await saveGradeRow(ctx, parcial, row, { values: { [crit]: "5" }, late: false, notSubmitted: false, feedback: "" }, "u1"));
    ok(await publishActivity(ctx, parcial, "u1"));
    // 40 % × 5 = 2.00, with the workshops still open.
    expect((await getGradebook(ctx)).rows[0].current.points).toBe("2.00");
  });

  it("hold only their own activity, keep their name in step, and leave with it", async () => {
    const parcial = ok(await plan.addStandaloneActivity(ctx, { periodId, name: "Parcial 1", weight: "40" })).id;
    const [single] = await items();
    expect(await plan.addActivity(ctx, { categoryId: single.id, name: "Otra", briefUrl: "" })).toMatchObject({ ok: false, field: "categoryId" });
    ok(await plan.updateActivity(ctx, parcial, { categoryId: single.id, name: "Parcial uno", briefUrl: "" }));
    expect((await items())[0]).toMatchObject({ name: "Parcial uno" });
    ok(await plan.updateCategory(ctx, single.id, { periodId, name: "Examen final", weight: "40" }));
    expect((await items())[0].activities[0].name).toBe("Examen final");
    ok(await plan.deleteActivity(ctx, parcial));
    expect(await items()).toEqual([]);
  });
});
