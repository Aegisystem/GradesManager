import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { enrollment } from "~/db/schema";

import type { ImportBlock } from "~/lib/roster-import";
import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { getSectionRoster, importRoster, isUniqueViolation, listMySections, sectionRoleOf } from "./sections.server";
import { getSessions, setSchedule, setSessionCancelled } from "./attendance.server";
import * as plan from "./plan.server";
import { inviteTeacher, listTeachers, setTeacherActive } from "./teachers.server";
import { createTerm } from "./terms.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };
const TEACHER = { email: "docente@example.edu", emailVerified: true };
const OTHER_TEACHER = { email: "otro@example.edu", emailVerified: true };
const ANA = { email: "ana@example.edu", emailVerified: true };

const block = (sectionNumber: string, termCode = "2027A"): ImportBlock => ({
  termCode,
  subjectCode: "22A57",
  subjectName: "INGENIERIA DE SOFTWARE",
  sectionNumber,
  teacherName: "DOCENTE DE PRUEBA",
  students: [
    { code: "2220270001", name: "PEREZ GOMEZ ANA", email: "ana@example.edu" },
    { code: "2220270002", name: "RUIZ LOPEZ BRUNO", email: "bruno@example.edu" },
  ],
});

let db: ReturnType<typeof createTestDb>;
beforeEach(async () => {
  db = createTestDb();
  await createTerm(db, admin, { code: "2027A", startsOn: "2027-02-01", endsOn: "2027-06-05" });
  await inviteTeacher(db, admin, TEACHER.email);
  await inviteTeacher(db, admin, OTHER_TEACHER.email);
});

describe("importRoster", () => {
  it("creates a section per block with its roster in MATR43 order", async () => {
    const results = await importRoster(db, teacherActor, TEACHER.email, [block("01"), block("02")]);
    expect(results.map((r) => r.status)).toEqual(["created", "created"]);
    const mine = await listMySections(db, teacherActor, TEACHER);
    expect(mine.teaching.map((s) => [s.sectionNumber, s.students])).toEqual([
      ["01", 2],
      ["02", 2],
    ]);
    const roster = await getSectionRoster(db, teacherActor, TEACHER, mine.teaching[0].id);
    expect(roster?.students.map((s) => s.code)).toEqual(["2220270001", "2220270002"]);
  });

  it("does not overwrite a section that already has a roster", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const [again] = await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    expect(again.status).toBe("already-has-roster");
  });

  it("refuses a block whose term does not exist", async () => {
    const [result] = await importRoster(db, teacherActor, TEACHER.email, [block("01", "2031B")]);
    expect(result.status).toBe("unknown-term");
  });

  it("refuses a section another teacher already created", async () => {
    await importRoster(db, teacherActor, OTHER_TEACHER.email, [block("01")]);
    const [result] = await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    expect(result.status).toBe("owned-by-other");
  });

  it("is forbidden to people who are not teachers", async () => {
    await expect(importRoster(db, nobody, ANA.email, [block("01")])).rejects.toBeInstanceOf(Forbidden);
  });

  it("asks an admin who does not teach to invite themselves first", async () => {
    const [result] = await importRoster(db, admin, "admin@example.edu", [block("01")]);
    expect(result.status).toBe("not-a-teacher");
  });
});

describe("importRoster, filling and long rosters", () => {
  it("fills an existing section that has no roster yet", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [{ ...block("01"), students: [] }].map((b) => ({ ...b, students: [] })));
    // A section with no students cannot be imported (validation requires students), so create it then empty it.
    await importRoster(db, teacherActor, TEACHER.email, [block("03")]);
    const [s] = (await listMySections(db, teacherActor, TEACHER)).teaching.filter((x) => x.sectionNumber === "03");
    await db.delete(enrollment).where(eq(enrollment.sectionId, s.id));
    const [result] = await importRoster(db, teacherActor, TEACHER.email, [block("03")]);
    expect(result.status).toBe("filled");
  });

  it("keeps MATR43 order for rosters longer than one insert", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ code: String(2220270100 + i), name: `PERSONA ${i}`, email: `p${i}@example.edu` }));
    await importRoster(db, teacherActor, TEACHER.email, [{ ...block("04"), students: many }]);
    const [s] = (await listMySections(db, teacherActor, TEACHER)).teaching.filter((x) => x.sectionNumber === "04");
    const roster = await getSectionRoster(db, teacherActor, TEACHER, s.id);
    expect(roster?.students.map((x) => x.code)).toEqual(many.map((m) => m.code));
  });

  it("matches a student whose sign-in email differs in case from the roster", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const mine = await listMySections(db, nobody, { email: "ANA@Example.EDU", emailVerified: true });
    expect(mine.enrolled).toHaveLength(1);
  });
});

describe("listMySections", () => {
  it("shows students the sections whose roster has their verified email", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const mine = await listMySections(db, nobody, ANA);
    expect(mine.enrolled.map((s) => [s.subjectCode, s.sectionNumber, s.termCode])).toEqual([["22A57", "01", "2027A"]]);
    expect(mine.teaching).toEqual([]);
  });

  it("shows nothing to a student who is not on any roster", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    expect(await listMySections(db, nobody, { email: "zoe@example.edu", emailVerified: true })).toEqual({
      teaching: [],
      enrolled: [],
    });
  });

  it("tells the teacher how much of the plan is weighed and when the next session is", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const [s] = (await listMySections(db, teacherActor, TEACHER, { today: "2027-02-03" })).teaching;
    expect(s).toMatchObject({ planTotal: 0, nextSession: null });
    const ctx = { db, actor: teacherActor, person: TEACHER, sectionId: s.id };
    const [c1] = (await plan.getPlan(ctx)).periods;
    await plan.addStandaloneActivity(ctx, { periodId: c1.id, name: "Parcial 1", weight: "30" });
    // Mondays from 2027-02-01; the one on the 8th is cancelled, so the next is the 15th.
    await setSchedule(ctx, [1], "2027-01-01");
    const eighth = (await getSessions(ctx)).sessions.find((x) => x.date === "2027-02-08")!;
    await setSessionCancelled(ctx, eighth.id, true);
    const [again] = (await listMySections(db, teacherActor, TEACHER, { today: "2027-02-03" })).teaching;
    expect(again).toMatchObject({ planTotal: 3000, nextSession: "2027-02-15", students: 2 });
  });

  it("shows nothing for an unverified email", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    expect((await listMySections(db, nobody, { ...ANA, emailVerified: false })).enrolled).toEqual([]);
  });
});

describe("sectionRoleOf and getSectionRoster", () => {
  it("knows the teacher and the students of a section", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const [s] = (await listMySections(db, teacherActor, TEACHER)).teaching;
    expect(await sectionRoleOf(db, TEACHER, s.id)).toBe("teacher");
    expect(await sectionRoleOf(db, ANA, s.id)).toBe("student");
    expect(await sectionRoleOf(db, OTHER_TEACHER, s.id)).toBeNull();
  });

  it("lets only the section's teacher or an admin see the roster", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const [s] = (await listMySections(db, teacherActor, TEACHER)).teaching;
    await expect(getSectionRoster(db, nobody, ANA, s.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(getSectionRoster(db, teacherActor, OTHER_TEACHER, s.id)).rejects.toBeInstanceOf(Forbidden);
    expect((await getSectionRoster(db, admin, { email: "admin@example.edu", emailVerified: true }, s.id))?.students).toHaveLength(2);
  });

  it("stops a deactivated teacher from seeing their roster", async () => {
    await importRoster(db, teacherActor, TEACHER.email, [block("01")]);
    const [s] = (await listMySections(db, teacherActor, TEACHER)).teaching;
    const row = (await listTeachers(db, admin)).find((t) => t.email === TEACHER.email)!;
    await setTeacherActive(db, admin, row.id, false);
    await expect(getSectionRoster(db, nobody, TEACHER, s.id)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("isUniqueViolation", () => {
  it("finds the constraint message on the error or on its wrapped cause", () => {
    expect(isUniqueViolation(new Error("D1_ERROR: UNIQUE constraint failed: section.term_id"))).toBe(true);
    expect(isUniqueViolation(new Error("Failed query", { cause: new Error("UNIQUE constraint failed") }))).toBe(true);
    expect(isUniqueViolation(new Error("no such table"))).toBe(false);
  });
});
