import { Ratio } from "./ratio";

/**
 * A student's grades across a whole section (CONTEXT.md: Category, Grading
 * Period, Final Grade, Current Grade, Needed to Pass; ADR 0001, 0004).
 * Pure and exact: rounding happens only where a grade is shown.
 */

/** The section's evaluation plan. Weights are basis points (10000 = 100 %). */
export type PlanShape = {
  periods: { id: string; categories: { id: string; weight: number; activityIds: string[] }[] }[];
};

/** An activity that does not count for this student: it leaves its group, and the others share the weight. */
export const EXEMPT = "exempt";
export type Exempt = typeof EXEMPT;

/**
 * The student's grade per activity. An activity counts only with a grade;
 * leave out (or set null) anything Pending, or unpublished for the current grade.
 * EXEMPT takes the activity out of its group for this student (CONTEXT.md: Exempt).
 */
export type CountedGrades = Readonly<Record<string, Ratio | Exempt | null | undefined>>;

const isGrade = (v: Ratio | Exempt | null | undefined): v is Ratio => v != null && v !== EXEMPT;

export type SectionGrade = {
  /**
   * A category's grade so far: its activities' points over all its activities, so anything not counted adds 0,
   * the same rule as the period and final grades. Null until one of its activities counts. Exempt activities
   * are left out of `total`.
   */
  categories: Map<string, { grade: Ratio | null; counted: number; total: number }>;
  periods: Map<string, { weight: number; points: Ratio; grade: Ratio | null; complete: boolean }>;
  /** Points accumulated toward 5.0. With every activity counted, this is the final grade (before bonus points). */
  points: Ratio;
  /** Share of the whole weight already evaluated, 0 to 1. */
  evaluated: Ratio;
  /** Share still open: unpublished, Pending, and categories with no activities yet. */
  open: Ratio;
  /** Whether the plan's weights add up to 100 %; otherwise the final grade and "needed to pass" mean nothing. */
  planComplete: boolean;
  complete: boolean;
};

const FULL = 10_000;

export function sectionGrade(plan: PlanShape, grades: CountedGrades): SectionGrade {
  const categories: SectionGrade["categories"] = new Map();
  const periods: SectionGrade["periods"] = new Map();
  let points = Ratio.zero();
  let evaluated = Ratio.zero();

  for (const period of plan.periods) {
    let periodPoints = Ratio.zero();
    let periodWeight = 0;
    let periodComplete = period.categories.length > 0;
    for (const category of period.categories) {
      periodWeight += category.weight;
      const ids = category.activityIds.filter((id) => grades[id] !== EXEMPT);
      const counted = ids.map((id) => grades[id]).filter(isGrade);
      const sum = counted.reduce((acc, v) => acc.add(v), Ratio.zero());
      const total = ids.length;
      categories.set(category.id, {
        grade: counted.length > 0 ? sum.div(Ratio.of(total)) : null,
        counted: counted.length,
        total,
      });
      if (total === 0 || counted.length < total) periodComplete = false;
      if (total === 0) continue;
      // Each activity carries weight / total of the whole; graded ones add their share times the grade.
      const share = Ratio.of(category.weight, FULL * total);
      periodPoints = periodPoints.add(share.mul(sum));
      evaluated = evaluated.add(share.mul(Ratio.of(counted.length)));
    }
    points = points.add(periodPoints);
    periods.set(period.id, {
      weight: periodWeight,
      points: periodPoints,
      // A period's grade is its points over its weight; with nothing counted in it yet there is no grade.
      grade: periodWeight > 0 && hasCounted(period, grades) ? periodPoints.div(Ratio.of(periodWeight, FULL)) : null,
      complete: periodComplete,
    });
  }

  // The plan can stop adding up to 100 % after publishing (a category added, removed or reweighted).
  const planWeight = plan.periods.reduce((n, p) => n + p.categories.reduce((m, c) => m + c.weight, 0), 0);
  const planComplete = planWeight === FULL;
  const open = Ratio.of(planWeight, FULL).sub(evaluated);
  return { categories, periods, points, evaluated, open, planComplete, complete: planComplete && open.compare(Ratio.zero()) <= 0 };
}

function hasCounted(period: PlanShape["periods"][number], grades: CountedGrades) {
  return period.categories.some((c) => c.activityIds.some((id) => isGrade(grades[id])));
}

export type NeededToPass =
  | { state: "reached" }
  | { state: "needs"; average: string }
  | { state: "unreachable" }
  /** The plan does not add up to 100 %, so no promise can be made. */
  | { state: "unknown" };

const PASS = Ratio.of(2995, 1000); // 3.00 after half-up rounding (ADR 0001)
const FIVE = Ratio.of(5);

/** The average needed on the open weight for the final grade to round to 3.00, rounded up so reaching it passes. */
export function neededToPass(points: Ratio, open: Ratio, planComplete = true): NeededToPass {
  if (!planComplete) return { state: "unknown" };
  if (points.compare(PASS) >= 0) return { state: "reached" };
  if (open.compare(Ratio.zero()) <= 0) return { state: "unreachable" };
  const average = PASS.sub(points).div(open);
  if (average.compare(FIVE) > 0) return { state: "unreachable" };
  return { state: "needs", average: average.ceilFixed(2) };
}

/** The final grade with bonus points (thousandths) added, never above 5.0 (CONTEXT.md: Bonus Points). */
export function withBonus(points: Ratio, bonusThousandths: number): Ratio {
  const total = points.add(Ratio.of(bonusThousandths, 1000));
  return total.compare(FIVE) > 0 ? FIVE : total;
}
