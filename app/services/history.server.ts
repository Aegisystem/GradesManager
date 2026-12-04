import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { user } from "~/db/auth-schema";
import type { Db } from "~/db/client";
import { historyEntry } from "~/db/schema";
import { assertCan } from "./forbidden";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * The section's History (CONTEXT.md). Entries are only ever inserted, in the
 * same D1 batch as the change they describe; the table's triggers refuse any
 * UPDATE or DELETE. Names and values are copied in, so entries stay readable.
 */

/** A student's grade on an activity at one moment: the grade (null while Pending), its 0 reason, and each criterion. */
export type GradeSnapshot = {
  grade: string | null;
  reason?: "late" | "not-submitted";
  /** The activity did not count for the student (Exempt, «No cuenta»). */
  exempt?: true;
  criteria: { name: string; value: string }[];
  feedback: string;
};

export type HistoryDetails =
  | { type: "grade"; activity: string; student: string; before: GradeSnapshot | null; after: GradeSnapshot }
  | { type: "weights"; scope: "plan" | "rubric"; activity?: string; changes: { name: string; before: number; after: number }[] }
  | { type: "publication"; activity: string; pending: number }
  | { type: "section"; action: "closed" | "reopened" }
  /** `amount` is in thousandths when `unit` is 1000; entries written before that have no unit and use hundredths. */
  | { type: "bonus"; action: "added" | "removed"; student: string; amount: number; unit?: 1000 };

export type HistoryKind = (typeof historyEntry.$inferInsert)["kind"];

type NewEntry = {
  sectionId: string;
  kind: HistoryKind;
  authorId: string;
  enrollmentId?: string | null;
  activityId?: string | null;
  reason?: string | null;
  details: HistoryDetails;
  createdAt: Date;
};

/** The insert for one entry, to run in the same batch as the change. */
export function recordEntry(db: Db, entry: NewEntry) {
  return db.insert(historyEntry).values({ id: crypto.randomUUID(), ...entry });
}

/** The insert for one entry that happens only when `condition` holds as the batch runs it. */
export function recordEntryIf(db: Db, entry: NewEntry, condition: SQL) {
  // Columns in table order: id, section, kind, author, enrollment, activity, reason, details, time.
  return db
    .insert(historyEntry)
    .select(
      sql`select ${crypto.randomUUID()}, ${entry.sectionId}, ${entry.kind}, ${entry.authorId}, ${entry.enrollmentId ?? null}, ${entry.activityId ?? null}, ${entry.reason ?? null}, ${JSON.stringify(entry.details)}, ${entry.createdAt.getTime()} where ${condition}`,
    );
}

const columns = {
  id: historyEntry.id,
  kind: historyEntry.kind,
  enrollmentId: historyEntry.enrollmentId,
  activityId: historyEntry.activityId,
  reason: historyEntry.reason,
  details: historyEntry.details,
  createdAt: historyEntry.createdAt,
  // The author's current display name; admins appear under their own name.
  authorName: user.name,
  authorEmail: user.email,
};

function shape<T extends { details: unknown; authorName: string | null; authorEmail: string | null }>(rows: T[]) {
  return rows.map(({ authorName, authorEmail, details, ...r }) => ({
    ...r,
    details: details as HistoryDetails,
    // Students read this: show a name, never an email address.
    author: authorName || (authorEmail ? "Docente" : "Alguien"),
  }));
}

/** Every entry of the section, newest first, for its teacher and admins. */
export async function listSectionHistory(ctx: PlanContext) {
  assertCan(ctx.actor, "viewHistory", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
  const rows = await ctx.db
    .select(columns)
    .from(historyEntry)
    .leftJoin(user, eq(user.id, historyEntry.authorId))
    .where(eq(historyEntry.sectionId, ctx.sectionId))
    .orderBy(desc(historyEntry.createdAt));
  return shape(rows);
}

/**
 * What one student sees: entries about their own grades and every plan change.
 * Callers have already checked that `enrollmentId` is this person's.
 */
export async function listStudentHistory(db: Db, sectionId: string, enrollmentId: string) {
  const rows = await db
    .select(columns)
    .from(historyEntry)
    .leftJoin(user, eq(user.id, historyEntry.authorId))
    .where(
      and(
        eq(historyEntry.sectionId, sectionId),
        or(
          eq(historyEntry.enrollmentId, enrollmentId),
          and(isNull(historyEntry.enrollmentId), inArray(historyEntry.kind, ["plan-change", "closing", "reopening"])),
        ),
      ),
    )
    .orderBy(desc(historyEntry.createdAt));
  return shape(rows);
}
