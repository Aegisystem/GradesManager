import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { getSessionSheet, getSessions, saveAttendance, setExcused, setSchedule, standing } from "./attendance.server";
import { inviteAssistant } from "./assistants.server";
import { Forbidden } from "./forbidden";
import type * as plan from "./plan.server";
import { getMyGrades } from "./publishing.server";
import { getGradebook } from "./section-grades.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const MONITOR = { email: "monitor@example.edu", emailVerified: true };
const ANA = { email: "ana@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;
let sessions: { id: string }[];
let ana: string;

beforeEach(async () => {
  db = createTestDb();
  // Mondays from September 7 to November 9, 2026: ten, minus October 12 (Día de la Raza) and November 2 (Todos los Santos) → 8.
  await createTerm(db, admin, { code: "2026B", startsOn: "2026-09-07", endsOn: "2026-11-09" });
  await inviteTeacher(db, admin, TEACHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    {
      termCode: "2026B",
      subjectCode: "22A57",
      subjectName: "INGENIERIA DE SOFTWARE",
      sectionNumber: "01",
      teacherName: null,
      students: [
        { code: "2220270001", name: "ANA PRUEBA", email: ANA.email },
        { code: "2220270002", name: "BRUNO PRUEBA", email: "bruno@example.edu" },
      ],
    },
  ]);
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId: (await listMySections(db, teacherActor, TEACHER)).teaching[0].id };
  ok(await setSchedule(ctx, [1], "2026-01-01"));
  sessions = (await getSessions(ctx)).sessions;
  ana = (await getSessionSheet(ctx, sessions[0].id)).students[0].id;
});

describe("attendance standing", () => {
  it("fails only strictly above 20 % unexcused, and alerts from 15 %", () => {
    expect(standing(10, 2, 0)).toMatchObject({ allowed: 2, failed: false, alert: true });
    expect(standing(10, 3, 0)).toMatchObject({ failed: true });
    expect(standing(20, 4, 3)).toMatchObject({ allowed: 4, failed: false });
    expect(standing(20, 2, 0)).toMatchObject({ alert: false });
    expect(standing(20, 3, 0)).toMatchObject({ alert: true });
    expect(standing(0, 0, 0)).toMatchObject({ failed: false, alert: false });
  });
});

describe("taking attendance", () => {
  it("saves a whole session at once and shows the student their count", async () => {
    expect(sessions).toHaveLength(8);
    ok(await saveAttendance(ctx, sessions[0].id, [ana], "u1"));
    ok(await saveAttendance(ctx, sessions[1].id, [ana], "u1"));
    const sheet = await getSessionSheet(ctx, sessions[0].id);
    expect(sheet.session.taken).toBe(true);
    expect(sheet.students.map((s) => s.absent)).toEqual([true, false]);
    const mine = await getMyGrades({ db, actor: nobody, person: ANA, sectionId: ctx.sectionId });
    // 2 of 8 planned: allowed is 1 (20 % of 8), so 2 is already a failure.
    expect(mine.attendance).toMatchObject({ planned: 8, unexcused: 2, allowed: 1, failed: true });
  });

  it("lets only the teacher excuse; excused absences don't count, and the gradebook flags failure beside the final grade", async () => {
    ok(await saveAttendance(ctx, sessions[0].id, [ana], "u1"));
    ok(await saveAttendance(ctx, sessions[1].id, [ana], "u1"));
    expect((await getGradebook(ctx)).rows[0].attendance.failed).toBe(true);
    ok(await inviteAssistant(ctx, MONITOR.email));
    const monitor = { ...ctx, actor: nobody, person: MONITOR };
    // A teaching assistant takes attendance but cannot excuse.
    ok(await saveAttendance(monitor, sessions[2].id, [], "u-monitor"));
    await expect(setExcused(monitor, sessions[0].id, ana, true)).rejects.toBeInstanceOf(Forbidden);
    ok(await setExcused(ctx, sessions[0].id, ana, true));
    expect((await getGradebook(ctx)).rows[0].attendance).toMatchObject({ unexcused: 1, excused: 1, failed: false });
  });

  it("keeps an excuse when the session is saved again, and refuses students", async () => {
    ok(await saveAttendance(ctx, sessions[0].id, [ana], "u1"));
    ok(await setExcused(ctx, sessions[0].id, ana, true));
    ok(await saveAttendance(ctx, sessions[0].id, [ana], "u1"));
    expect((await getSessionSheet(ctx, sessions[0].id)).students[0]).toMatchObject({ absent: true, excused: true });
    await expect(saveAttendance({ ...ctx, actor: nobody, person: ANA }, sessions[0].id, [], "u9")).rejects.toBeInstanceOf(Forbidden);
  });
});
