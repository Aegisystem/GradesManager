import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { activity, activityMark, criterion, criterionGrade, enrollment } from "~/db/schema";
import { activityGrade, type CriterionSpec } from "~/lib/grades/activity-grade";
import { parseCriterionValue } from "~/lib/grades/grade-input";
import { PUBLISHED_ROW_ERROR } from "~/lib/grades/messages";
import { can } from "~/lib/permissions";
import { assertCan, Forbidden } from "./forbidden";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Grading one activity: the sheet of students × criteria and saving a
 * student's row. Grade math comes from the pure engine (ADR 0001, 0003).
 */
export type GradingContext = PlanContext;

export type RowGrade =
  | { state: "pending" }
  | { state: "graded"; fixed: string; reason?: "late" | "not-submitted" };

const FEEDBACK_MAX = 2000;

export { PUBLISHED_ROW_ERROR };

async function loadActivity(ctx: GradingContext, activityId: string) {
  const found = await ctx.db
    .select({ id: activity.id, name: activity.name, requiresOnTime: activity.requiresOnTime, publishedAt: activity.publishedAt })
    .from(activity)
    .where(and(eq(activity.id, activityId), eq(activity.sectionId, ctx.sectionId)))
    .get();
  if (!found) throw new Forbidden("gradeActivity");
  const role = await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId);
  // Teaching assistants are assigned activities in a later slice; until then none is assigned.
  assertCan(ctx.actor, "gradeActivity", { role, assignedToActivity: false, published: found.publishedAt !== null });
  const criteria = await criteriaOf(ctx.db, activityId);
  return { ...found, criteria, mayPublish: can(ctx.actor, "publishGrades", { role }) };
}

/** An activity's rubric in order. Callers check access first. */
export function criteriaOf(db: Db, activityId: string): Promise<(CriterionSpec & { name: string })[]> {
  return db
    .select({ id: criterion.id, name: criterion.name, weight: criterion.weight, kind: criterion.kind, maxPoints: criterion.maxPoints })
    .from(criterion)
    .where(eq(criterion.activityId, activityId))
    .orderBy(asc(criterion.position));
}

/** One student's grade on one activity, as shown everywhere (the teacher's sheet and the student's view). */
export function rowGrade(
  criteria: CriterionSpec[],
  values: Record<string, number | null>,
  mark: { late: boolean; notSubmitted: boolean },
  requiresOnTime: boolean,
): RowGrade {
  const result = activityGrade({ criteria, values, late: mark.late, notSubmitted: mark.notSubmitted, requiresOnTime });
  if (result.state === "pending") return { state: "pending" };
  const fixed = result.grade.toFixed(2);
  return result.reason ? { state: "graded", fixed, reason: result.reason } : { state: "graded", fixed };
}

/** Every active student's row on one activity, in roster order. Callers check access first. */
export async function readRows(
  db: Db,
  sectionId: string,
  act: { id: string; requiresOnTime: boolean; criteria: CriterionSpec[] },
) {
  const [students, grades, marks] = await Promise.all([
    db
      .select({ id: enrollment.id, code: enrollment.studentCode, name: enrollment.name })
      .from(enrollment)
      .where(and(eq(enrollment.sectionId, sectionId), isNull(enrollment.withdrawnAt)))
      .orderBy(asc(enrollment.position)),
    db
      .select({ enrollmentId: criterionGrade.enrollmentId, criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .where(eq(criterion.activityId, act.id)),
    db.select().from(activityMark).where(eq(activityMark.activityId, act.id)),
  ]);

  return students.map((s) => {
    const values: Record<string, number | null> = Object.fromEntries(act.criteria.map((c) => [c.id, null]));
    for (const g of grades) if (g.enrollmentId === s.id) values[g.criterionId] = g.value;
    const mark = marks.find((m) => m.enrollmentId === s.id);
    const flags = { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false };
    return {
      enrollmentId: s.id,
      code: s.code,
      name: s.name,
      values,
      ...flags,
      feedback: mark?.feedback ?? "",
      grade: rowGrade(act.criteria, values, flags, act.requiresOnTime),
    };
  });
}

export async function getGradingSheet(ctx: GradingContext, activityId: string) {
  const act = await loadActivity(ctx, activityId);
  const rows = await readRows(ctx.db, ctx.sectionId, act);
  return {
    activity: {
      id: act.id,
      name: act.name,
      requiresOnTime: act.requiresOnTime,
      published: act.publishedAt !== null,
      criteria: act.criteria,
    },
    /** Whether this person may publish (teachers and admins; never teaching assistants). */
    mayPublish: act.mayPublish,
    rows,
  };
}

export type RowInput = {
  /** Raw cell text per criterion id; missing ids are left as they are. */
  values: Record<string, string>;
  late: boolean;
  notSubmitted: boolean;
  feedback: string;
};

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

export async function saveGradeRow(
  ctx: GradingContext,
  activityId: string,
  enrollmentId: string,
  input: RowInput,
  graderId: string,
): Promise<SaveResult> {
  const act = await loadActivity(ctx, activityId);
  const student = await ctx.db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.id, enrollmentId), eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
    .get();
  if (!student) return { ok: false, errors: { row: "Ese estudiante no está en la lista de clase de este grupo." } };

  const byId = new Map(act.criteria.map((c) => [c.id, c]));
  const errors: Record<string, string> = {};
  const parsed = new Map<string, number | null>();
  // Not Submitted makes the grade 0 without touching the criteria, so removing the mark brings them back.
  for (const [criterionId, raw] of input.notSubmitted ? [] : Object.entries(input.values)) {
    const spec = byId.get(criterionId);
    if (!spec) {
      errors.row = "Llegó una nota para un criterio que no es de esta actividad.";
      continue;
    }
    const value = parseCriterionValue(raw, spec);
    if (value.ok) parsed.set(criterionId, value.value);
    else errors[criterionId] = value.error;
  }
  const feedback = input.feedback.length > FEEDBACK_MAX * 2 ? input.feedback : input.feedback.trim();
  if (feedback.length > FEEDBACK_MAX) errors.feedback = `La observación puede tener máximo ${FEEDBACK_MAX} caracteres.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // Late only matters on activities that require on-time delivery.
  const late = act.requiresOnTime && input.late;

  const now = new Date();
  const revision = crypto.randomUUID();
  const toSet = [...parsed].filter(([, v]) => v !== null) as [string, number][];
  const toClear = [...parsed].filter(([, v]) => v === null).map(([id]) => id);

  // The row may be written while the activity is unpublished, or while this student is still Pending in it:
  // their first grade after publishing is not an Amendment (ADR 0003). The check runs inside the batch, so a
  // publish that lands between reading and writing cannot be overtaken. Anything else goes through amendments.
  const writable = sql`(
    exists (select 1 from ${activity} where ${activity.id} = ${activityId} and ${activity.publishedAt} is null)
    or (
      not exists (
        select 1 from ${criterionGrade} inner join ${criterion} on ${criterion.id} = ${criterionGrade.criterionId}
        where ${criterion.activityId} = ${activityId} and ${criterionGrade.enrollmentId} = ${enrollmentId}
      )
      and not exists (
        select 1 from ${activityMark} inner join ${activity} on ${activity.id} = ${activityMark.activityId}
        where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId}
          and (${activityMark.notSubmitted} = 1 or (${activityMark.late} = 1 and ${activity.requiresOnTime} = 1))
      )
    )
  )`;
  // The mark is written first, and only when the row is writable. The criteria then follow only if this
  // save's revision is the one on the mark, so the whole row is written or none of it.
  const claimed = sql`exists (
    select 1 from ${activityMark}
    where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId}
      and ${activityMark.revision} = ${revision}
  )`;

  const changes = await runAll(ctx.db, [
    ctx.db
      .insert(activityMark)
      .select(
        // Columns in table order: activity, enrollment, late, not submitted, feedback, revision, author, time.
        sql`select ${activityId}, ${enrollmentId}, ${late ? 1 : 0}, ${input.notSubmitted ? 1 : 0}, ${feedback || null}, ${revision}, ${graderId}, ${now.getTime()} where ${writable}`,
      )
      .onConflictDoUpdate({
        target: [activityMark.activityId, activityMark.enrollmentId],
        set: { late, notSubmitted: input.notSubmitted, feedback: feedback || null, revision, updatedBy: graderId, updatedAt: now },
      }),
    ...toSet.map(([criterionId, value]) =>
      ctx.db
        .insert(criterionGrade)
        .select(sql`select ${enrollmentId}, ${criterionId}, ${value}, ${graderId}, ${now.getTime()} where ${claimed}`)
        .onConflictDoUpdate({
          target: [criterionGrade.enrollmentId, criterionGrade.criterionId],
          set: { value, gradedBy: graderId, updatedAt: now },
        }),
    ),
    ...(toClear.length > 0
      ? [
          ctx.db
            .delete(criterionGrade)
            .where(and(eq(criterionGrade.enrollmentId, enrollmentId), inArray(criterionGrade.criterionId, toClear), claimed)),
        ]
      : []),
  ]);
  if (changes[0] === 0) return { ok: false, errors: { row: PUBLISHED_ROW_ERROR } };
  return { ok: true };
}
