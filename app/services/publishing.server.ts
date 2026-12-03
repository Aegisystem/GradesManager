import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import { activity, activityMark, category, criterion, criterionGrade, enrollment, gradingPeriod } from "~/db/schema";
import { normalizeEmail } from "~/lib/email";
import { valueInput } from "~/lib/grades/grade-input";
import { FULL } from "~/lib/plan/weights";
import { assertCan, Forbidden } from "./forbidden";
import { criteriaOf, readRows, rowGrade } from "./grading.server";
import { isPlanComplete, type PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Publishing an activity (irreversible) and what a student sees of their
 * own published grades. Unpublished activities never leave the server for
 * students: every query here filters on publishedAt.
 */

export type PublishResult = { ok: true; pending: number } | { ok: false; error: string };

const ALREADY_PUBLISHED = "Esta actividad ya está publicada.";

export async function publishActivity(ctx: PlanContext, activityId: string, publisherId: string): Promise<PublishResult> {
  const found = await ctx.db
    .select({ id: activity.id, publishedAt: activity.publishedAt, requiresOnTime: activity.requiresOnTime })
    .from(activity)
    .where(and(eq(activity.id, activityId), eq(activity.sectionId, ctx.sectionId)))
    .get();
  if (!found) throw new Forbidden("publishGrades");
  assertCan(ctx.actor, "publishGrades", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
  if (found.publishedAt) return { ok: false, error: ALREADY_PUBLISHED };

  // Grades can be published only on a complete plan and a complete rubric.
  const [planComplete, criteria] = await Promise.all([isPlanComplete(ctx.db, ctx.sectionId), criteriaOf(ctx.db, activityId)]);
  if (!planComplete) return { ok: false, error: "El plan de evaluación no suma 100 %. Ajusta los pesos antes de publicar." };
  if (criteria.length === 0 || criteria.reduce((sum, c) => sum + c.weight, 0) !== FULL) {
    return { ok: false, error: "La rúbrica de esta actividad no suma 100 %. Ajústala antes de publicar." };
  }

  const rows = await readRows(ctx.db, ctx.sectionId, { id: activityId, requiresOnTime: found.requiresOnTime, criteria });
  const pending = rows.filter((r) => r.grade.state === "pending").length;
  // Conditional update: two clicks at once publish only once.
  const published = await ctx.db
    .update(activity)
    .set({ publishedAt: new Date(), publishedBy: publisherId })
    .where(and(eq(activity.id, activityId), isNull(activity.publishedAt)))
    .returning({ id: activity.id });
  if (published.length === 0) return { ok: false, error: ALREADY_PUBLISHED };
  return { ok: true, pending };
}

/**
 * A student's own published grades in one section. Withdrawn students keep
 * read-only access (docs/implementation-plan.md), so the roster lookup here
 * does not filter them out.
 */
export async function getMyGrades(ctx: PlanContext) {
  if (!ctx.person.emailVerified) throw new Forbidden("viewOwnGrades");
  const me = await ctx.db
    .select({ id: enrollment.id, withdrawnAt: enrollment.withdrawnAt })
    .from(enrollment)
    .where(and(eq(enrollment.sectionId, ctx.sectionId), eq(enrollment.email, normalizeEmail(ctx.person.email))))
    .get();
  if (!me) throw new Forbidden("viewOwnGrades");
  assertCan(ctx.actor, "viewOwnGrades", { role: "student" });

  const publishedHere = and(eq(activity.sectionId, ctx.sectionId), isNotNull(activity.publishedAt));
  const [activities, criteria, grades, marks] = await Promise.all([
    ctx.db
      .select({
        id: activity.id,
        name: activity.name,
        briefUrl: activity.briefUrl,
        requiresOnTime: activity.requiresOnTime,
        publishedAt: activity.publishedAt,
        category: category.name,
        periodId: gradingPeriod.id,
        period: gradingPeriod.name,
      })
      .from(activity)
      .innerJoin(category, eq(category.id, activity.categoryId))
      .innerJoin(gradingPeriod, eq(gradingPeriod.id, category.gradingPeriodId))
      .where(publishedHere)
      .orderBy(asc(gradingPeriod.position), asc(category.position), asc(activity.position)),
    ctx.db
      .select({
        id: criterion.id,
        activityId: criterion.activityId,
        name: criterion.name,
        weight: criterion.weight,
        kind: criterion.kind,
        maxPoints: criterion.maxPoints,
      })
      .from(criterion)
      .innerJoin(activity, eq(activity.id, criterion.activityId))
      .where(publishedHere)
      .orderBy(asc(criterion.position)),
    ctx.db
      .select({ criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .innerJoin(activity, eq(activity.id, criterion.activityId))
      .where(and(eq(criterionGrade.enrollmentId, me.id), publishedHere)),
    ctx.db
      .select({ activityId: activityMark.activityId, late: activityMark.late, notSubmitted: activityMark.notSubmitted, feedback: activityMark.feedback })
      .from(activityMark)
      .innerJoin(activity, eq(activity.id, activityMark.activityId))
      .where(and(eq(activityMark.enrollmentId, me.id), publishedHere)),
  ]);

  const valueOf = new Map(grades.map((g) => [g.criterionId, g.value]));
  return {
    withdrawn: me.withdrawnAt !== null,
    activities: activities.map((a) => {
      const own = criteria.filter((c) => c.activityId === a.id);
      const mark = marks.find((m) => m.activityId === a.id);
      const values = Object.fromEntries(own.map((c) => [c.id, valueOf.get(c.id) ?? null]));
      const grade = rowGrade(own, values, { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false }, a.requiresOnTime);
      return {
        id: a.id,
        name: a.name,
        category: a.category,
        periodId: a.periodId,
        period: a.period,
        publishedAt: a.publishedAt,
        briefUrl: a.briefUrl,
        feedback: mark?.feedback ?? "",
        grade,
        criteria: own.map((c) => {
          const outOf = c.kind === "points" ? valueInput(c.maxPoints) : "5";
          const v = values[c.id];
          // Pending: nothing to show yet. Late or Not Submitted: the grade is 0 and the criteria do not count.
          // Otherwise an empty criterion counts as 0 (ADR 0003), so it shows 0 rather than a dash.
          const shown = grade.state === "pending" ? "—" : grade.reason ? "No cuenta" : `${valueInput(v ?? 0)} de ${outOf}`;
          return { id: c.id, name: c.name, weight: c.weight, shown, empty: grade.state === "graded" && !grade.reason && v === null };
        }),
      };
    }),
  };
}
