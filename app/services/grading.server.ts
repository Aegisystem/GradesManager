import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { runAll } from "~/db/batch";
import { activity, activityMark, criterion, criterionGrade, enrollment } from "~/db/schema";
import { activityGrade, type CriterionSpec } from "~/lib/grades/activity-grade";
import { parseCriterionValue } from "~/lib/grades/grade-input";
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
  const criteria: (CriterionSpec & { name: string })[] = await ctx.db
    .select({ id: criterion.id, name: criterion.name, weight: criterion.weight, kind: criterion.kind, maxPoints: criterion.maxPoints })
    .from(criterion)
    .where(eq(criterion.activityId, activityId))
    .orderBy(asc(criterion.position));
  return { ...found, criteria };
}

function gradeOf(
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

export async function getGradingSheet(ctx: GradingContext, activityId: string) {
  const act = await loadActivity(ctx, activityId);
  const [students, grades, marks] = await Promise.all([
    ctx.db
      .select({ id: enrollment.id, code: enrollment.studentCode, name: enrollment.name })
      .from(enrollment)
      .where(and(eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
      .orderBy(asc(enrollment.position)),
    ctx.db
      .select({ enrollmentId: criterionGrade.enrollmentId, criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .where(eq(criterion.activityId, activityId)),
    ctx.db.select().from(activityMark).where(eq(activityMark.activityId, activityId)),
  ]);

  const rows = students.map((s) => {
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
      grade: gradeOf(act.criteria, values, flags, act.requiresOnTime),
    };
  });

  return {
    activity: {
      id: act.id,
      name: act.name,
      requiresOnTime: act.requiresOnTime,
      published: act.publishedAt !== null,
      criteria: act.criteria,
    },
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

export type SaveResult =
  | { ok: true; row: { enrollmentId: string; grade: RowGrade } }
  | { ok: false; errors: Record<string, string> };

export async function saveGradeRow(
  ctx: GradingContext,
  activityId: string,
  enrollmentId: string,
  input: RowInput,
  graderId: string,
): Promise<SaveResult> {
  const act = await loadActivity(ctx, activityId);
  if (act.publishedAt) {
    return { ok: false, errors: { row: "Esta actividad ya está publicada. Las modificaciones con motivo llegan en una próxima versión." } };
  }
  const student = await ctx.db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.id, enrollmentId), eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
    .get();
  if (!student) return { ok: false, errors: { row: "Ese estudiante no está en la lista de clase de este grupo." } };

  const byId = new Map(act.criteria.map((c) => [c.id, c]));
  const errors: Record<string, string> = {};
  const parsed = new Map<string, number | null>();
  for (const [criterionId, raw] of Object.entries(input.values)) {
    const spec = byId.get(criterionId);
    if (!spec) {
      errors.row = "Llegó una nota para un criterio que no es de esta actividad.";
      continue;
    }
    const value = parseCriterionValue(raw, spec);
    if (value.ok) parsed.set(criterionId, value.value);
    else errors[criterionId] = value.error;
  }
  const feedback = input.feedback.replace(/\s+$/g, "").replace(/^\s+/g, "");
  if (feedback.length > FEEDBACK_MAX) errors.feedback = `La observación puede tener máximo ${FEEDBACK_MAX} caracteres.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  // Not submitted sets every criterion to 0 (CONTEXT.md).
  if (input.notSubmitted) for (const c of act.criteria) parsed.set(c.id, 0);

  const now = new Date();
  const toSet = [...parsed].filter(([, v]) => v !== null) as [string, number][];
  const toClear = [...parsed].filter(([, v]) => v === null).map(([id]) => id);
  await runAll(ctx.db, [
    ...toSet.map(([criterionId, value]) =>
      ctx.db
        .insert(criterionGrade)
        .values({ enrollmentId, criterionId, value, gradedBy: graderId, updatedAt: now })
        .onConflictDoUpdate({
          target: [criterionGrade.enrollmentId, criterionGrade.criterionId],
          set: { value, gradedBy: graderId, updatedAt: now },
        }),
    ),
    ...(toClear.length > 0
      ? [
          ctx.db
            .delete(criterionGrade)
            .where(and(eq(criterionGrade.enrollmentId, enrollmentId), inArray(criterionGrade.criterionId, toClear))),
        ]
      : []),
    ctx.db
      .insert(activityMark)
      .values({
        activityId,
        enrollmentId,
        late: input.late,
        notSubmitted: input.notSubmitted,
        feedback: feedback || null,
        updatedBy: graderId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [activityMark.activityId, activityMark.enrollmentId],
        set: { late: input.late, notSubmitted: input.notSubmitted, feedback: feedback || null, updatedBy: graderId, updatedAt: now },
      }),
  ]);

  const sheet = await getGradingSheet(ctx, activityId);
  const row = sheet.rows.find((r) => r.enrollmentId === enrollmentId)!;
  return { ok: true, row: { enrollmentId, grade: row.grade } };
}
