import { and, asc, eq, isNull } from "drizzle-orm";

import type { Db } from "~/db/client";
import { activity, activityMark, category, criterion, criterionGrade, enrollment, gradingPeriod } from "~/db/schema";
import { activityGrade, type CriterionSpec } from "~/lib/grades/activity-grade";
import { Ratio } from "~/lib/grades/ratio";
import { EXEMPT, neededToPass, sectionGrade, withBonus, type CountedGrades, type Exempt, type PlanShape } from "~/lib/grades/section-grade";
import { attendanceStandings } from "./attendance.server";
import { listBonus } from "./bonus.server";
import { assertCan } from "./forbidden";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Section-wide grades: the plan as the grade engine sees it, every
 * student's activity grades, and the teacher's read-only gradebook
 * (CONTEXT.md: Gradebook, Current Grade, Final Grade; ADR 0001, 0004).
 */

/** The section's plan in order, with every activity (published or not). Callers check access first. */
export async function readPlan(db: Db, sectionId: string) {
  const [periods, categories, activities] = await Promise.all([
    db
      .select({ id: gradingPeriod.id, name: gradingPeriod.name })
      .from(gradingPeriod)
      .where(eq(gradingPeriod.sectionId, sectionId))
      .orderBy(asc(gradingPeriod.position)),
    db
      .select({ id: category.id, periodId: category.gradingPeriodId, name: category.name, weight: category.weight, kind: category.kind })
      .from(category)
      .where(eq(category.sectionId, sectionId))
      .orderBy(asc(category.position)),
    db
      .select({
        id: activity.id,
        categoryId: activity.categoryId,
        name: activity.name,
        briefUrl: activity.briefUrl,
        requiresOnTime: activity.requiresOnTime,
        publishedAt: activity.publishedAt,
      })
      .from(activity)
      .where(eq(activity.sectionId, sectionId))
      .orderBy(asc(activity.position)),
  ]);
  const shaped = periods.map((p) => ({
    ...p,
    categories: categories
      .filter((c) => c.periodId === p.id)
      .map((c) => ({ ...c, activities: activities.filter((a) => a.categoryId === c.id) })),
  }));
  const shape: PlanShape = {
    periods: shaped.map((p) => ({
      id: p.id,
      categories: p.categories.map((c) => ({ id: c.id, weight: c.weight, activityIds: c.activities.map((a) => a.id) })),
    })),
  };
  return { periods: shaped, shape };
}

type Plan = Awaited<ReturnType<typeof readPlan>>;
type GradeRow = { enrollmentId: string; criterionId: string; value: number };
type MarkRow = { enrollmentId: string; activityId: string; late: boolean; notSubmitted: boolean; exempt: boolean; feedback?: string | null };

/** One student's criterion values and marks, looked up by id. Build it once per student. */
export type StudentRecord = { values: ReadonlyMap<string, number>; marks: ReadonlyMap<string, MarkRow> };

/** Groups a section's grade and mark rows by student in one pass, so the per-student math never rescans them. */
export function recordsByStudent(grades: GradeRow[], marks: MarkRow[]): Map<string, StudentRecord> {
  const byStudent = new Map<string, { values: Map<string, number>; marks: Map<string, MarkRow> }>();
  const of = (id: string) => {
    let r = byStudent.get(id);
    if (!r) byStudent.set(id, (r = { values: new Map(), marks: new Map() }));
    return r;
  };
  for (const g of grades) of(g.enrollmentId).values.set(g.criterionId, g.value);
  for (const m of marks) of(m.enrollmentId).marks.set(m.activityId, m);
  return byStudent;
}

const NO_RECORD: StudentRecord = { values: new Map(), marks: new Map() };

/** Every activity's exact grade for one student: a Ratio, EXEMPT when it does not count for them, or null while Pending. */
export function activityGradesOf(
  plan: Plan,
  criteriaByActivity: ReadonlyMap<string, CriterionSpec[]>,
  record: StudentRecord = NO_RECORD,
): Map<string, Ratio | Exempt | null> {
  const result = new Map<string, Ratio | Exempt | null>();
  for (const p of plan.periods) {
    for (const c of p.categories) {
      for (const a of c.activities) {
        const criteria = criteriaByActivity.get(a.id) ?? [];
        const mark = record.marks.get(a.id);
        const g = activityGrade({
          criteria,
          values: Object.fromEntries(criteria.map((cr) => [cr.id, record.values.get(cr.id) ?? null])),
          late: mark?.late ?? false,
          notSubmitted: mark?.notSubmitted ?? false,
          exempt: mark?.exempt ?? false,
          requiresOnTime: a.requiresOnTime,
        });
        result.set(a.id, g.state === "graded" ? g.grade : g.state === "exempt" ? EXEMPT : null);
      }
    }
  }
  return result;
}

/** The ids of the section's published activities. Build it once per request. */
export function publishedIds(plan: Plan): ReadonlySet<string> {
  return new Set(plan.periods.flatMap((p) => p.categories.flatMap((c) => c.activities.filter((a) => a.publishedAt).map((a) => a.id))));
}

const HUNDRED = Ratio.of(100);

/** A student's Current Grade: published, graded activities only (ADR 0004). */
export function currentGrade(plan: Plan, published: ReadonlySet<string>, grades: ReadonlyMap<string, Ratio | Exempt | null>, bonus = 0) {
  const counted: CountedGrades = Object.fromEntries([...grades].filter(([id]) => published.has(id)));
  const s = sectionGrade(plan.shape, counted);
  // Whole percents for display: open rounds up, so a sliver still open never shows as "100 % evaluado".
  const openPercent = Math.max(0, Number(s.open.mul(HUNDRED).ceilFixed(0)));
  return {
    // Bonus points count in what the student has, capped at 5.0; "needed to pass" leaves them out (ADR 0004).
    points: withBonus(s.points, bonus).toFixed(2),
    // With a complete plan the two always add up to 100.
    evaluatedPercent: s.planComplete ? 100 - openPercent : Number(s.evaluated.mul(HUNDRED).toFixed(0)),
    openPercent,
    planComplete: s.planComplete,
    needed: neededToPass(s.points, s.open, s.planComplete),
  };
}

/** Criteria of every activity in the section, by activity, in rubric order. */
export async function criteriaBySection(db: Db, sectionId: string) {
  const rows = await db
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
    .where(eq(activity.sectionId, sectionId))
    .orderBy(asc(criterion.position));
  const byActivity = new Map<string, (CriterionSpec & { name: string })[]>();
  for (const { activityId, ...c } of rows) byActivity.set(activityId, [...(byActivity.get(activityId) ?? []), c]);
  return byActivity;
}

/**
 * The teacher's read-only Gradebook: active students in roster order × every
 * activity, plus category averages, grading-period grades, the Current Grade
 * students see and the Final Grade with everything graded so far.
 */
export async function getGradebook(ctx: PlanContext, { detail = false } = {}) {
  const role = await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId);
  assertCan(ctx.actor, "viewCurrentAndFinalGrades", { role });
  const { db, sectionId } = ctx;
  const [plan, criteria, students, grades, marks, bonus, attendance] = await Promise.all([
    readPlan(db, sectionId),
    criteriaBySection(db, sectionId),
    db
      .select({ id: enrollment.id, code: enrollment.studentCode, name: enrollment.name })
      .from(enrollment)
      .where(and(eq(enrollment.sectionId, sectionId), isNull(enrollment.withdrawnAt)))
      .orderBy(asc(enrollment.position)),
    db
      .select({ enrollmentId: criterionGrade.enrollmentId, criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(enrollment, eq(enrollment.id, criterionGrade.enrollmentId))
      // Withdrawn students are not in the gradebook, so their rows are not read either.
      .where(and(eq(enrollment.sectionId, sectionId), isNull(enrollment.withdrawnAt))),
    db
      .select({
        enrollmentId: activityMark.enrollmentId,
        activityId: activityMark.activityId,
        late: activityMark.late,
        notSubmitted: activityMark.notSubmitted,
        exempt: activityMark.exempt,
        feedback: activityMark.feedback,
      })
      .from(activityMark)
      .innerJoin(enrollment, eq(enrollment.id, activityMark.enrollmentId))
      .where(and(eq(enrollment.sectionId, sectionId), isNull(enrollment.withdrawnAt))),
    listBonus(db, sectionId),
    attendanceStandings(db, sectionId),
  ]);

  const bonusOf = new Map<string, number>();
  for (const b of bonus) bonusOf.set(b.enrollmentId, (bonusOf.get(b.enrollmentId) ?? 0) + b.amount);
  // Workers Free allows little CPU per request: group the rows once instead of rescanning them per student.
  const records = recordsByStudent(grades, marks);
  const published = publishedIds(plan);
  const rows = students.map((s) => {
    const byActivity = activityGradesOf(plan, criteria, records.get(s.id));
    const all = sectionGrade(plan.shape, Object.fromEntries(byActivity));
    return {
      enrollmentId: s.id,
      code: s.code,
      name: s.name,
      activities: Object.fromEntries([...byActivity].map(([id, g]) => [id, g && g !== EXEMPT ? g.toFixed(2) : null])),
      /** Activities that do not count for this student (Exempt, «No cuenta»). */
      exempt: [...byActivity].filter(([, g]) => g === EXEMPT).map(([id]) => id),
      categories: Object.fromEntries(
        [...all.categories].map(([id, c]) => [id, { grade: c.grade ? c.grade.toFixed(2) : null, complete: c.total > 0 && c.counted === c.total }]),
      ),
      periods: Object.fromEntries([...all.periods].map(([id, p]) => [id, { grade: p.grade ? p.grade.toFixed(2) : null, complete: p.complete }])),
      current: currentGrade(plan, published, byActivity, bonusOf.get(s.id) ?? 0),
      bonus: bonusOf.get(s.id) ?? 0,
      // The final grade is still computed; an attendance failure is flagged beside it (CONTEXT.md).
      attendance: attendance.of(s.id),
      final: { grade: withBonus(all.points, bonusOf.get(s.id) ?? 0).toFixed(2), complete: all.complete },
      // For the full export: each criterion's value as entered, by criterion id.
      ...(detail
        ? {
            values: Object.fromEntries(records.get(s.id)?.values ?? new Map()),
            marks: Object.fromEntries(
              [...(records.get(s.id)?.marks ?? new Map())].map(([id, m]) => [
                id,
                { late: m.late, notSubmitted: m.notSubmitted, exempt: m.exempt, feedback: m.feedback ?? "" },
              ]),
            ),
          }
        : {}),
    };
  });

  return {
    periods: plan.periods.map((p) => ({
      id: p.id,
      name: p.name,
      weight: p.categories.reduce((sum, c) => sum + c.weight, 0),
      categories: p.categories.map((c) => ({
        id: c.id,
        name: c.name,
        weight: c.weight,
        kind: c.kind,
        activities: c.activities.map((a) => ({
          id: a.id,
          name: a.name,
          published: a.publishedAt !== null,
          ...(detail
            ? { criteria: (criteria.get(a.id) ?? []).map((cr) => ({ id: cr.id, name: cr.name, weight: cr.weight, kind: cr.kind, maxPoints: cr.maxPoints })) }
            : {}),
        })),
      })),
    })),
    /** The plan's total weight in basis points; anything but 10000 makes the final grade meaningless. */
    planTotal: plan.periods.reduce((n, p) => n + p.categories.reduce((m, c) => m + c.weight, 0), 0),
    rows,
  };
}
