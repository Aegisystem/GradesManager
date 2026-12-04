import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { category, classSession, enrollment, section, teacher, teachingAssistant, term } from "~/db/schema";
import { normalizeEmail } from "~/lib/email";
import type { Actor, SectionRole } from "~/lib/permissions";
import type { ImportBlock, RosterEntry } from "~/lib/roster-import";
import { isClosed } from "./closing.server";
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
  closedAt: Date | null;
  students: number;
  /** For a section the person is enrolled in: they were withdrawn and keep read-only access. */
  withdrawn?: boolean;
  /** For a section the person teaches: the plan's total weight in basis points (10000 = 100 %). */
  planTotal?: number;
  /** For a section the person teaches: the date (YYYY-MM-DD) of the next session that is not cancelled, from `today` on. */
  nextSession?: string | null;
};

const summaryColumns = {
  id: section.id,
  termCode: term.code,
  subjectCode: section.subjectCode,
  subjectName: section.subjectName,
  sectionNumber: section.sectionNumber,
  teacherName: section.teacherName,
  closedAt: section.closedAt,
};

/** The sections someone teaches (when they are an active teacher) and the ones they are enrolled in. */
export async function listMySections(
  db: Db,
  actor: Actor,
  person: Person,
  { includeEnrolled = true, today }: { includeEnrolled?: boolean; today?: string } = {},
) {
  const email = normalizeEmail(person.email);
  // The plan's weight and the next session ride in the same query as correlated subqueries: no extra round trips.
  const glance = {
    planTotal: sql<number>`(select coalesce(sum(${category.weight}), 0) from ${category} where ${category.sectionId} = ${section.id})`.mapWith(
      Number,
    ),
    nextSession: today
      ? sql<string | null>`(select min(${classSession.date}) from ${classSession} where ${classSession.sectionId} = ${section.id} and ${classSession.cancelledAt} is null and ${classSession.date} >= ${today})`
      : sql<string | null>`null`,
  };
  const teaching: SectionSummary[] = actor.isTeacher
    ? await db
        .select({ ...summaryColumns, students: count(enrollment.id), ...glance })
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
  // A teaching assistant here may be a student elsewhere: roles are per section.
  const assists = await db
    .select({ id: teachingAssistant.id })
    .from(teachingAssistant)
    .where(and(eq(teachingAssistant.sectionId, sectionId), eq(teachingAssistant.email, email), isNull(teachingAssistant.removedAt)))
    .get();
  if (assists) return "teachingAssistant";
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

// ---- Re-uploading a roster (CONTEXT.md: Roster, Withdrawn) ----

export type RosterDiff = {
  joining: RosterEntry[];
  /** Students on the roster now who are not in the new file: they become Withdrawn. */
  leaving: { code: string; name: string }[];
  /** Withdrawn students who are back in the new file. */
  restored: { code: string; name: string }[];
  /** Same code, different name or email: listed, applied only with the rest on confirmation. */
  changed: { code: string; before: { name: string; email: string }; after: { name: string; email: string } }[];
  unchanged: number;
  /** The file lists the same students in another order: applying stores the new MATR43 order. */
  reordered: boolean;
  /** Identifies this exact diff, so a confirmation applies what the teacher saw and nothing else. */
  signature: string;
};

async function rosterOf(db: Db, actor: Actor, person: Person, sectionId: string) {
  assertCan(actor, "manageRoster", { role: await sectionRoleOf(db, person, sectionId) });
  return db
    .select({
      id: enrollment.id,
      code: enrollment.studentCode,
      name: enrollment.name,
      email: enrollment.email,
      position: enrollment.position,
      withdrawnAt: enrollment.withdrawnAt,
    })
    .from(enrollment)
    .where(eq(enrollment.sectionId, sectionId));
}

function diffOf(current: Awaited<ReturnType<typeof rosterOf>>, students: RosterEntry[]): RosterDiff {
  const byCode = new Map(current.map((e) => [e.code, e]));
  const incoming = new Set(students.map((s) => s.code));
  const diff: Omit<RosterDiff, "signature" | "reordered"> = { joining: [], leaving: [], restored: [], changed: [], unchanged: 0 };
  for (const s of students) {
    const e = byCode.get(s.code);
    if (!e) {
      diff.joining.push(s);
      continue;
    }
    if (e.withdrawnAt) diff.restored.push({ code: s.code, name: s.name });
    if (e.name !== s.name || e.email !== s.email) {
      diff.changed.push({ code: s.code, before: { name: e.name, email: e.email }, after: { name: s.name, email: s.email } });
    } else if (!e.withdrawnAt) diff.unchanged++;
  }
  for (const e of current) if (!e.withdrawnAt && !incoming.has(e.code)) diff.leaving.push({ code: e.code, name: e.name });
  // The order is part of what is applied (exports keep the MATR43 order), so it is part of the signature too.
  const order = students.map((s) => s.code);
  const reordered = students.some((s, i) => {
    const e = byCode.get(s.code);
    return e !== undefined && !e.withdrawnAt && e.position !== i;
  });
  return { ...diff, reordered, signature: JSON.stringify([diff.joining, diff.leaving, diff.restored, diff.changed, order]) };
}

/** What uploading this roster again would change. Nothing is written. */
export async function diffRoster(db: Db, actor: Actor, person: Person, sectionId: string, students: RosterEntry[]) {
  return diffOf(await rosterOf(db, actor, person, sectionId), students);
}

/**
 * Applies a re-uploaded roster the teacher has seen as a diff. If the roster
 * changed since (the signature no longer matches), nothing is written and the
 * new diff comes back. Leaving students become Withdrawn and keep their grades.
 */
export async function applyRoster(
  db: Db,
  actor: Actor,
  person: Person,
  sectionId: string,
  students: RosterEntry[],
  signature: string,
): Promise<{ ok: true; diff: RosterDiff } | { ok: false; diff: RosterDiff; closed?: true }> {
  const current = await rosterOf(db, actor, person, sectionId);
  const diff = diffOf(current, students);
  if (await isClosed(db, sectionId)) return { ok: false, diff, closed: true };
  if (diff.signature !== signature) return { ok: false, diff };
  const byCode = new Map(current.map((e) => [e.code, e]));
  const now = new Date();
  const statements = [];
  // The new file's order becomes the roster order (exports keep it).
  // Only rows that change are written: the free D1 quota is shared.
  for (const [position, s] of students.entries()) {
    const e = byCode.get(s.code);
    if (e && (e.name !== s.name || e.email !== s.email || e.position !== position || e.withdrawnAt)) {
      statements.push(db.update(enrollment).set({ name: s.name, email: s.email, position, withdrawnAt: null }).where(eq(enrollment.id, e.id)));
    }
  }
  const joining = diff.joining.map((s) => ({
    id: crypto.randomUUID(),
    sectionId,
    studentCode: s.code,
    name: s.name,
    email: s.email,
    position: students.findIndex((x) => x.code === s.code),
    withdrawnAt: null,
    createdAt: now,
  }));
  const leaving = current.filter((e) => !e.withdrawnAt && diff.leaving.some((l) => l.code === e.code)).map((e) => e.id);
  for (let i = 0; i < leaving.length; i += 90) {
    statements.push(db.update(enrollment).set({ withdrawnAt: now }).where(inArray(enrollment.id, leaving.slice(i, i + 90))));
  }
  try {
    await runAll(db, [...statements, ...insertEnrollments(db, joining)]);
  } catch (error) {
    // Another upload applied first: show what this file would change now.
    if (!isUniqueViolation(error)) throw error;
    return { ok: false, diff: diffOf(await rosterOf(db, actor, person, sectionId), students) };
  }
  return { ok: true, diff };
}
