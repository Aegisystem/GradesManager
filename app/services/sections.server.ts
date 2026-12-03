import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { enrollment, section, teacher, term } from "~/db/schema";
import { normalizeEmail } from "~/lib/email";
import type { Actor, SectionRole } from "~/lib/permissions";
import type { ImportBlock } from "~/lib/roster-import";
import { assertCan } from "./forbidden";

export type ImportStatus = "created" | "filled" | "already-has-roster" | "unknown-term" | "owned-by-other" | "not-a-teacher";
export type ImportResult = { subjectCode: string; sectionNumber: string; termCode: string; status: ImportStatus };

type Person = { email: string; emailVerified: boolean };

// D1 allows 100 bound parameters per statement.
const D1_MAX_PARAMS = 100;

/** Drizzle wraps driver errors; the constraint message can be on the error or its cause. */
export function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: unknown } | null)?.cause;
  return /UNIQUE/i.test(String(error)) || /UNIQUE/i.test(String(cause));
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
  if (rows.length === 0) return [];
  const perInsert = Math.floor(D1_MAX_PARAMS / Object.keys(rows[0]).length);
  const statements = [];
  for (let i = 0; i < rows.length; i += perInsert) {
    statements.push(db.insert(enrollment).values(rows.slice(i, i + perInsert)));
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
  // One read for every section these blocks could match, with its roster size.
  const termIds = [...new Set(blocks.map((b) => terms.get(b.termCode)).filter((id): id is string => id !== undefined))];
  const existingRows =
    termIds.length === 0
      ? []
      : await db
          .select({
            id: section.id,
            termId: section.termId,
            subjectCode: section.subjectCode,
            sectionNumber: section.sectionNumber,
            teacherId: section.teacherId,
            students: count(enrollment.id),
          })
          .from(section)
          .leftJoin(enrollment, eq(enrollment.sectionId, section.id))
          .where(inArray(section.termId, termIds))
          .groupBy(section.id);
  const existing = new Map(existingRows.map((s) => [`${s.termId}|${s.subjectCode}|${s.sectionNumber}`, s]));
  const results: ImportResult[] = [];

  for (const b of blocks) {
    const termId = terms.get(b.termCode);
    if (!termId) {
      results.push(report(b, "unknown-term"));
      continue;
    }
    const now = new Date();
    const found = existing.get(`${termId}|${b.subjectCode}|${b.sectionNumber}`);

    if (found && found.teacherId !== me.id) {
      results.push(report(b, "owned-by-other"));
      continue;
    }
    if (found && found.students > 0) {
      results.push(report(b, "already-has-roster"));
      continue;
    }
    try {
      if (found) {
        await runAll(db, insertEnrollments(db, enrollmentRows(found.id, b.students, now)));
        results.push(report(b, "filled"));
        continue;
      }
      const sectionId = crypto.randomUUID();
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
      // Someone created or filled the same section in the same instant.
      if (!isUniqueViolation(error)) throw error;
      results.push(report(b, found ? "already-has-roster" : "owned-by-other"));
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
  /** For a section the person is enrolled in: they were withdrawn and keep read-only access. */
  withdrawn?: boolean;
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
export async function listMySections(db: Db, actor: Actor, person: Person, { includeEnrolled = true } = {}) {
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
  const enrolled = includeEnrolled && person.emailVerified
    ? (
        await db
          .select({ ...summaryColumns, withdrawnAt: enrollment.withdrawnAt })
          .from(enrollment)
          .innerJoin(section, eq(section.id, enrollment.sectionId))
          .innerJoin(term, eq(term.id, section.termId))
          // Withdrawn students keep read-only access to their grades.
          .where(eq(enrollment.email, email))
          .orderBy(desc(term.startsOn), asc(section.subjectCode), asc(section.sectionNumber))
      ).map(({ withdrawnAt, ...s }) => ({ ...s, students: 0, withdrawn: withdrawnAt !== null }))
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

/** The section's title data, for pages whose access was already checked. */
export function getSectionHeader(db: Db, sectionId: string) {
  return db
    .select(summaryColumns)
    .from(section)
    .innerJoin(term, eq(term.id, section.termId))
    .where(eq(section.id, sectionId))
    .get();
}
