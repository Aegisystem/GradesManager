import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { clearOverride, getGradingSheet, saveGradeRow, saveTeamRow } from "./grading.server";
import * as plan from "./plan.server";
import { publishActivity } from "./publishing.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTeam, deleteTeam, listTeams, setTeam } from "./teams.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};
const blank = { values: {}, late: false, notSubmitted: false, feedback: "" };

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let act: string;
let crit: string;
let ids: Record<string, string>;
let teamA: string;
let teamB: string;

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
      students: ["ANA", "BRUNO", "CARLA"].map((n, i) => ({ code: `222027000${i + 1}`, name: `${n} PRUEBA`, email: `${n.toLowerCase()}@example.edu` })),
    },
  ]);
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId: (await listMySections(db, teacherActor, TEACHER)).teaching[0].id };
  const [c1] = (await plan.getPlan(ctx)).periods;
  const cat = ok(await plan.addCategory(ctx, { periodId: c1.id, name: "Proyecto", weight: "100" })).id;
  act = ok(await plan.addActivity(ctx, { categoryId: cat, name: "Entrega 1", briefUrl: "" })).id;
  ok(await plan.updateActivity(ctx, act, { categoryId: cat, name: "Entrega 1", briefUrl: "", byTeam: true }));
  crit = ok(await plan.addCriterion(ctx, act, { name: "Calidad", weight: "100", kind: "scale", maxPoints: "" })).id;
  ok(await createTeam(ctx, "Equipo A"));
  ok(await createTeam(ctx, "Equipo B"));
  const listed = await listTeams(ctx);
  [teamA, teamB] = listed.teams.map((t) => t.id);
  ids = Object.fromEntries(listed.students.map((s) => [s.name.split(" ")[0], s.id]));
  ok(await setTeam(ctx, ids.ANA, teamA));
  ok(await setTeam(ctx, ids.BRUNO, teamA));
  ok(await setTeam(ctx, ids.CARLA, teamB));
});

const gradeOf = async (id: string) => (await getGradingSheet(ctx, act)).rows.find((r) => r.enrollmentId === id)!.grade;

describe("teams", () => {
  it("copy a team grade to every member at grading time", async () => {
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4" } }, "u1"));
    expect(await gradeOf(ids.ANA)).toEqual({ state: "graded", fixed: "4.00" });
    expect(await gradeOf(ids.BRUNO)).toEqual({ state: "graded", fixed: "4.00" });
    expect(await gradeOf(ids.CARLA)).toEqual({ state: "pending" });
  });

  it("keep an Override: a member graded on their own is not overwritten by the team", async () => {
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4" } }, "u1"));
    ok(await saveGradeRow(ctx, act, ids.BRUNO, { ...blank, notSubmitted: true }, "u1"));
    const second = ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4,5" } }, "u1"));
    expect(second.skipped).toEqual(["BRUNO PRUEBA"]);
    expect(await gradeOf(ids.ANA)).toEqual({ state: "graded", fixed: "4.50" });
    expect(await gradeOf(ids.BRUNO)).toMatchObject({ state: "graded", fixed: "0.00", reason: "not-submitted" });
    // Clearing the Override puts him back on the team grade next time.
    await clearOverride(ctx, act, ids.BRUNO);
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4,5" } }, "u1"));
    expect(await gradeOf(ids.BRUNO)).toEqual({ state: "graded", fixed: "4.50" });
  });

  it("make no Override from feedback alone, and leave criteria the team form leaves blank", async () => {
    const crit2 = ok(await plan.addCriterion(ctx, act, { name: "Exposición", weight: "0", kind: "scale", maxPoints: "" })).id;
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4", [crit2]: "5" } }, "u1"));
    // Personal feedback on Ana does not take her off the team grade.
    ok(await saveGradeRow(ctx, act, ids.ANA, { ...blank, values: { [crit]: "4", [crit2]: "5" }, feedback: "Bien" }, "u1"));
    // A later team save with only the first criterion keeps the second one.
    const again = ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "3", [crit2]: "" } }, "u1"));
    expect(again.skipped).toEqual([]);
    const ana = (await getGradingSheet(ctx, act)).rows.find((r) => r.enrollmentId === ids.ANA)!;
    expect(ana.values[crit2]).toBe(500);
    expect(ana.feedback).toBe("");
  });

  it("save a whole team or nobody: a missing reason after publishing stops every member", async () => {
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4" } }, "u1"));
    await publishActivity(ctx, act, "u1");
    expect(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "5" } }, "u1")).toMatchObject({ ok: false, errors: { reason: expect.any(String) } });
    expect(await gradeOf(ids.ANA)).toEqual({ state: "graded", fixed: "4.00" });
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "5" }, reason: "Recalificación del equipo" }, "u1"));
    expect(await gradeOf(ids.BRUNO)).toEqual({ state: "graded", fixed: "5.00" });
  });

  it("never change grades already entered when membership changes", async () => {
    ok(await saveTeamRow(ctx, act, teamA, { ...blank, values: { [crit]: "4" } }, "u1"));
    ok(await setTeam(ctx, ids.ANA, teamB));
    expect(await gradeOf(ids.ANA)).toEqual({ state: "graded", fixed: "4.00" });
    ok(await saveTeamRow(ctx, act, teamB, { ...blank, values: { [crit]: "3" } }, "u1"));
    expect(await gradeOf(ids.ANA)).toEqual({ state: "graded", fixed: "3.00" });
    expect(await deleteTeam(ctx, teamB)).toMatchObject({ ok: false });
  });

  it("are managed only by the teacher", async () => {
    await expect(createTeam({ ...ctx, actor: nobody, person: { email: "ana@example.edu", emailVerified: true } }, "X")).rejects.toBeInstanceOf(Forbidden);
  });
});
