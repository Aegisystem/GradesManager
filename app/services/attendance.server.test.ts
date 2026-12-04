import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { classSession } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { addExtraSession, getSessions, setSchedule, setSessionCancelled } from "./attendance.server";
import { Forbidden } from "./forbidden";
import type * as plan from "./plan.server";
import { importRoster, listMySections } from "./sections.server";
import { inviteTeacher } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const ok = <T extends { ok: boolean }>(r: T) => {
  expect(r).toMatchObject({ ok: true });
  return r as Extract<T, { ok: true }>;
};

let db: ReturnType<typeof createTestDb>;
let ctx: plan.PlanContext;

beforeEach(async () => {
  db = createTestDb();
  // 2026A runs February 2 to March 27, 2026: March 23 (San José, moved) is a holiday.
  await createTerm(db, admin, { code: "2026A", startsOn: "2026-02-02", endsOn: "2026-03-27" });
  await inviteTeacher(db, admin, TEACHER.email);
  await importRoster(db, teacherActor, TEACHER.email, [
    {
      termCode: "2026A",
      subjectCode: "22A57",
      subjectName: "INGENIERIA DE SOFTWARE",
      sectionNumber: "01",
      teacherName: null,
      students: [{ code: "2220270001", name: "ANA PRUEBA", email: "ana@example.edu" }],
    },
  ]);
  ctx = { db, actor: teacherActor, person: TEACHER, sectionId: (await listMySections(db, teacherActor, TEACHER)).teaching[0].id };
});

const dates = async () => (await getSessions(ctx)).sessions.map((s) => s.date);

describe("schedule and sessions", () => {
  it("generates the term's classes on the schedule's weekdays, skipping holidays", async () => {
    ok(await setSchedule(ctx, [1], "2026-01-01"));
    const mondays = await dates();
    expect(mondays[0]).toBe("2026-02-02");
    expect(mondays).not.toContain("2026-03-23");
    expect(mondays).toHaveLength(7); // 8 Mondays minus San José
    expect(await setSchedule(ctx, [], "2026-01-01")).toMatchObject({ ok: false, field: "weekdays" });
    expect(await setSchedule(ctx, [1, 2, 3, 4], "2026-01-01")).toMatchObject({ ok: false, field: "weekdays" });
  });

  it("regenerates only future sessions without attendance when the schedule changes", async () => {
    ok(await setSchedule(ctx, [1], "2026-01-01"));
    // Attendance was taken on March 2; today is March 4.
    await db.update(classSession).set({ takenAt: new Date() }).where(eq(classSession.date, "2026-03-02"));
    ok(await setSchedule(ctx, [3], "2026-03-04"));
    const after = await dates();
    expect(after).toContain("2026-02-23"); // past: kept
    expect(after).toContain("2026-03-02"); // attendance taken: kept
    expect(after).not.toContain("2026-03-09"); // future Monday: gone
    expect(after).toContain("2026-03-04"); // Wednesdays from today
    expect(after).toContain("2026-03-25");
  });

  it("keeps a cancelled session cancelled when the schedule changes", async () => {
    ok(await setSchedule(ctx, [1], "2026-01-01"));
    const march2 = (await getSessions(ctx)).sessions.find((s) => s.date === "2026-03-02")!;
    ok(await setSessionCancelled(ctx, march2.id, true));
    ok(await setSchedule(ctx, [1, 3], "2026-02-20"));
    expect((await getSessions(ctx)).sessions.find((s) => s.date === "2026-03-02")).toMatchObject({ cancelled: true });
  });

  it("does not count cancelled sessions as planned, and counts extra ones", async () => {
    ok(await setSchedule(ctx, [1], "2026-01-01"));
    const first = (await getSessions(ctx)).sessions[0];
    ok(await setSessionCancelled(ctx, first.id, true));
    ok(await addExtraSession(ctx, "2026-02-07"));
    expect(await addExtraSession(ctx, "2026-02-07")).toMatchObject({ ok: false, field: "date" });
    expect(await addExtraSession(ctx, "2026-05-01")).toMatchObject({ ok: false, field: "date" });
    const s = await getSessions(ctx);
    expect(s.planned).toBe(7); // 7 Mondays − 1 cancelled + 1 extra
    expect(s.sessions.find((x) => x.date === "2026-02-07")).toMatchObject({ kind: "extra", cancelled: false });
  });

  it("is managed only by the section's teacher", async () => {
    await expect(setSchedule({ ...ctx, actor: nobody, person: { email: "ana@example.edu", emailVerified: true } }, [1])).rejects.toBeInstanceOf(Forbidden);
  });
});
