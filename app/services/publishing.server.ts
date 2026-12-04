import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { runAll } from "~/db/batch";
import { activity, activityMark, criterion, criterionGrade, enrollment, section } from "~/db/schema";
import { normalizeEmail } from "~/lib/email";
import { valueInput } from "~/lib/grades/grade-input";
import { FULL } from "~/lib/plan/weights";
import { attendanceStandings } from "./attendance.server";
import { listBonus } from "./bonus.server";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { assertCan, Forbidden } from "./forbidden";
import { listStudentHistory, recordEntryIf } from "./history.server";
import { criteriaOf, readRows, rowGrade } from "./grading.server";
import { isPlanComplete, type PlanContext } from "./plan.server";
import { activityGradesOf, currentGrade, publishedIds, readPlan, recordsByStudent } from "./section-grades.server";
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
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };

  // Grades can be published only on a complete plan and a complete rubric.
  const [planComplete, criteria] = await Promise.all([isPlanComplete(ctx.db, ctx.sectionId), criteriaOf(ctx.db, activityId)]);
  if (!planComplete) return { ok: false, error: "El plan de evaluación no suma 100 %. Ajusta los pesos antes de publicar." };
  if (criteria.length === 0 || criteria.reduce((sum, c) => sum + c.weight, 0) !== FULL) {
    return { ok: false, error: "La rúbrica de esta actividad no suma 100 %. Ajústala antes de publicar." };
  }

  const rows = await readRows(ctx.db, ctx.sectionId, { id: activityId, requiresOnTime: found.requiresOnTime, criteria });
  const pending = rows.filter((r) => r.grade.state === "pending").length;
  // Conditional update: two clicks at once publish only once. The History entry goes in the same batch,
  // and only if this publish is the one that took effect.
  const now = new Date();
  const name = await ctx.db.select({ name: activity.name }).from(activity).where(eq(activity.id, activityId)).get();
  const [changed] = await runAll(ctx.db, [
    ctx.db
      .update(activity)
      .set({ publishedAt: now, publishedBy: publisherId })
      .where(
        and(
          eq(activity.id, activityId),
          isNull(activity.publishedAt),
          // A close that lands mid-publish wins.
          sql`not exists (select 1 from ${section} where ${section.id} = ${ctx.sectionId} and ${section.closedAt} is not null)`,
        ),
      ),
    recordEntryIf(
      ctx.db,
      {
        sectionId: ctx.sectionId,
        kind: "publication",
        authorId: publisherId,
        activityId,
        createdAt: now,
        details: { type: "publication", activity: name?.name ?? "", pending },
      },
      // changes() is the row count of the previous statement in this batch: only the publish that took effect is recorded.
      sql`changes() = 1`,
    ),
  ]);
  if (changed === 0) return { ok: false, error: ALREADY_PUBLISHED };
  return { ok: true, pending };
}

/**
 * A student's own published grades in one section, with their Current Grade
 * and what they need to pass (ADR 0004). Withdrawn students keep read-only
 * access (docs/implementation-plan.md), so the roster lookup here does not
 * filter them out.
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
  // The plan (every activity, for each category's share of weight) stays on the server; only published activities leave it.
  const [plan, criteria, grades, marks] = await Promise.all([
    readPlan(ctx.db, ctx.sectionId),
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
      .select({ enrollmentId: criterionGrade.enrollmentId, criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .innerJoin(activity, eq(activity.id, criterion.activityId))
      .where(and(eq(criterionGrade.enrollmentId, me.id), publishedHere)),
    ctx.db
      .select({
        enrollmentId: activityMark.enrollmentId,
        activityId: activityMark.activityId,
        late: activityMark.late,
        notSubmitted: activityMark.notSubmitted,
        exempt: activityMark.exempt,
        feedback: activityMark.feedback,
      })
      .from(activityMark)
      .innerJoin(activity, eq(activity.id, activityMark.activityId))
      .where(and(eq(activityMark.enrollmentId, me.id), publishedHere)),
  ]);

  const criteriaByActivity = new Map<string, typeof criteria>();
  for (const c of criteria) criteriaByActivity.set(c.activityId, [...(criteriaByActivity.get(c.activityId) ?? []), c]);
  const valueOf = new Map(grades.map((g) => [g.criterionId, g.value]));
  const exact = activityGradesOf(plan, criteriaByActivity, recordsByStudent(grades, marks).get(me.id));

  const activities = plan.periods.flatMap((p) =>
    p.categories.flatMap((c) =>
      c.activities
        .filter((a) => a.publishedAt !== null)
        .map((a) => {
          const own = criteriaByActivity.get(a.id) ?? [];
          const mark = marks.find((m) => m.activityId === a.id);
          const values = Object.fromEntries(own.map((cr) => [cr.id, valueOf.get(cr.id) ?? null]));
          const grade = rowGrade(
            own,
            values,
            { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false, exempt: mark?.exempt ?? false },
            a.requiresOnTime,
          );
          return {
            id: a.id,
            name: a.name,
            category: c.name,
            // A standalone activity is its own plan item: the student sees its weight instead of a group name.
            standaloneWeight: c.kind === "single" ? c.weight : null,
            periodId: p.id,
            period: p.name,
            publishedAt: a.publishedAt,
            briefUrl: a.briefUrl,
            feedback: mark?.feedback ?? "",
            grade,
            criteria: own.map((cr) => {
              const outOf = cr.kind === "points" ? valueInput(cr.maxPoints) : "5";
              const v = values[cr.id];
              // Pending or Exempt: nothing to show. Late or Not Submitted: the grade is 0 and the criteria do not count.
              // Otherwise an empty criterion counts as 0 (ADR 0003), so it shows 0 rather than a dash.
              const shown = grade.state !== "graded" ? "—" : grade.reason ? "No cuenta" : `${valueInput(v ?? 0)} de ${outOf}`;
              return { id: cr.id, name: cr.name, weight: cr.weight, shown, empty: grade.state === "graded" && !grade.reason && v === null };
            }),
          };
        }),
    ),
  );

  const [history, bonus, attendance] = await Promise.all([
    listStudentHistory(ctx.db, ctx.sectionId, me.id),
    listBonus(ctx.db, ctx.sectionId, me.id),
    attendanceStandings(ctx.db, ctx.sectionId, me.id),
  ]);
  // Like grades, bonus points reach students only once something is published (the teacher may still be drafting).
  const shownBonus = activities.length > 0 ? bonus : [];
  const bonusTotal = shownBonus.reduce((sum, b) => sum + b.amount, 0);
  return {
    withdrawn: me.withdrawnAt !== null,
    current: currentGrade(plan, publishedIds(plan), exact, bonusTotal),
    activities,
    history,
    attendance: attendance.of(me.id),
    bonus: shownBonus.map((b) => ({ id: b.id, amount: b.amount, reason: b.reason, createdAt: b.createdAt })),
  };
}
