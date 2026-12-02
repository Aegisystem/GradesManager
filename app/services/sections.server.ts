import { and, asc, count, desc, eq, isNull } from "drizzle-orm";

import type { Db } from "~/db/client";
import { enrollment, section, teacher, term } from "~/db/schema";
import { normalizeEmail } from "~/lib/email";
import type { Actor, SectionRole } from "~/lib/permissions";
import type { ImportBlock } from "~/lib/roster-import";
import { assertCan } from "./forbidden";

export type ImportStatus = "created" | "filled" | "already-has-roster" | "unknown-term" | "owned-by-other" | "not-a-teacher";
export type ImportResult = { subjectCode: string; sectionNumber: string; termCode: string; status: ImportStatus };

type Person = { email: string; emailVerified: boolean };

// D1 allows 100 bound parameters per statement; an enrollment row binds 8.
const ROWS_PER_INSERT = 12;

/** Runs statements atomically on D1 (batch); one by one on the SQLite used in tests. */
async function runAll(db: Db, statements: { run: () => unknown }[]): Promise<void> {
  if (statements.length === 0) return;
  const batch = (db as { batch?: (s: unknown[]) => Promise<unknown> }).batch;
  if (batch) await batch.call(db, statements);
  else for (const statement of statements) await statement.run();
}

function enrollmentRows(sectionId: string, students: ImportBlock["students"], now: Date) {
  return students.map((s, position) => ({
    id: crypto.randomUUID(),
    sectionId,
    studentCode: s.code,
    name: s.name,
    email: s.email,
    position,
    withdrawnAt: null,
    createdAt: now,
  }));
}

function insertEnrollments(db: Db, rows: ReturnType<typeof enrollmentRows>) {
  const statements = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    statements.push(db.insert(enrollment).values(rows.slice(i, i + ROWS_PER_INSERT)));
  }
  return statements;
}

/** Creates or fills the teacher's sections from MATR43 blocks. Each block is reported on its own. */
export async function importRoster(
  db: Db,
  actor: Actor,
  teacherEmail: string,
  blocks: ImportBlock[],
): Promise<ImportResult[]> {
  assertCan(actor, "createSection");
  const report = (b: ImportBlock, status: ImportStatus): ImportResult => ({
    subjectCode: b.subjectCode,
    sectionNumber: b.sectionNumber,
    termCode: b.termCode,
    status,
  });

  const me = await db
    .select({ id: teacher.id })
    .from(teacher)
    .where(and(eq(teacher.email, normalizeEmail(teacherEmail)), isNull(teacher.deactivatedAt)))
    .get();
  if (!me) return blocks.map((b) => report(b, "not-a-teacher"));

  const terms = new Map((await db.select({ id: term.id, code: term.code }).from(term)).map((t) => [t.code, t.id]));
  const results: ImportResult[] = [];

  for (const b of blocks) {
    const termId = terms.get(b.termCode);
    if (!termId) {
      results.push(report(b, "unknown-term"));
      continue;
    }
    const now = new Date();
    const existing = await db
      .select({ id: section.id, teacherId: section.teacherId })
      .from(section)
      .where(and(eq(section.termId, termId), eq(section.subjectCode, b.subjectCode), eq(section.sectionNumber, b.sectionNumber)))
      .get();

    if (existing && existing.teacherId !== me.id) {
      results.push(report(b, "owned-by-other"));
      continue;
    }
    if (existing) {
      const [{ value }] = await db.select({ value: count() }).from(enrollment).where(eq(enrollment.sectionId, existing.id));
      if (value > 0) {
        results.push(report(b, "already-has-roster"));
        continue;
      }
      await runAll(db, insertEnrollments(db, enrollmentRows(existing.id, b.students, now)));
      results.push(report(b, "filled"));
      continue;
    }

    const sectionId = crypto.randomUUID();
    try {
      await runAll(db, [
        db.insert(section).values({
          id: sectionId,
          termId,
          subjectCode: b.subjectCode,
          subjectName: b.subjectName,
          sectionNumber: b.sectionNumber,
          teacherId: me.id,
          teacherName: b.teacherName,
          createdAt: now,
          updatedAt: now,
        }),
        ...insertEnrollments(db, enrollmentRows(sectionId, b.students, now)),
      ]);
      results.push(report(b, "created"));
    } catch (error) {
      // Someone created the same section in the same instant.
      if (String(error).includes("UNIQUE")) results.push(report(b, "owned-by-other"));
      else throw error;
    }
  }
  return results;
}

export type SectionSummary = {
  id: string;
  termCode: string;
  subjectCode: string;
  subjectName: string;
  sectionNumber: string;
  teacherName: string | null;
  students: number;
};

const summaryColumns = {
  id: section.id,
  termCode: term.code,
  subjectCode: section.subjectCode,
  subjectName: section.subjectName,
  sectionNumber: section.sectionNumber,
  teacherName: section.teacherName,
};

/** The sections someone teaches (when they are an active teacher) and the ones they are enrolled in. */
export async function listMySections(db: Db, actor: Actor, person: Person) {
  const email = normalizeEmail(person.email);
  const teaching: SectionSummary[] = actor.isTeacher
    ? await db
        .select({ ...summaryColumns, students: count(enrollment.id) })
        .from(section)
        .innerJoin(term, eq(term.id, section.termId))
        .innerJoin(teacher, eq(teacher.id, section.teacherId))
        .leftJoin(enrollment, and(eq(enrollment.sectionId, section.id), isNull(enrollment.withdrawnAt)))
        .where(eq(teacher.email, email))
        .groupBy(section.id)
        .orderBy(desc(term.startsOn), asc(section.subjectCode), asc(section.sectionNumber))
    : [];
  const enrolled = person.emailVerified
    ? (
        await db
          .select(summaryColumns)
          .from(enrollment)
          .innerJoin(section, eq(section.id, enrollment.sectionId))
          .innerJoin(term, eq(term.id, section.termId))
          .where(and(eq(enrollment.email, email), isNull(enrollment.withdrawnAt)))
          .orderBy(desc(term.startsOn), asc(section.subjectCode), asc(section.sectionNumber))
      ).map((s) => ({ ...s, students: 0 }))
    : [];
  return { teaching, enrolled };
}

/** The person's role in one section, from the roster and the section's teacher. */
export async function sectionRoleOf(db: Db, person: Person, sectionId: string): Promise<SectionRole | null> {
  if (!person.emailVerified) return null;
  const email = normalizeEmail(person.email);
  const teaches = await db
    .select({ id: section.id })
    .from(section)
    .innerJoin(teacher, eq(teacher.id, section.teacherId))
    .where(and(eq(section.id, sectionId), eq(teacher.email, email)))
    .get();
  if (teaches) return "teacher";
  const enrolled = await db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.sectionId, sectionId), eq(enrollment.email, email), isNull(enrollment.withdrawnAt)))
    .get();
  return enrolled ? "student" : null;
}

/** A section and its roster in MATR43 order, for its teacher or an admin. */
export async function getSectionRoster(db: Db, actor: Actor, person: Person, sectionId: string) {
  assertCan(actor, "manageRoster", { role: await sectionRoleOf(db, person, sectionId) });
  const info = await db
    .select(summaryColumns)
    .from(section)
    .innerJoin(term, eq(term.id, section.termId))
    .where(eq(section.id, sectionId))
    .get();
  if (!info) return null;
  const students = await db
    .select({ code: enrollment.studentCode, name: enrollment.name, email: enrollment.email })
    .from(enrollment)
    .where(and(eq(enrollment.sectionId, sectionId), isNull(enrollment.withdrawnAt)))
    .orderBy(asc(enrollment.position));
  return { section: info, students };
}
