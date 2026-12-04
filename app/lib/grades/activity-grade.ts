import { Ratio } from "./ratio";

/**
 * The grade of one student on one activity (CONTEXT.md: Activity, Criterion,
 * Pending, Not Submitted, Late Submission, Exempt; ADR 0003). Pure and exact.
 */
export type CriterionSpec = {
  id: string;
  /** Basis points: 10000 = 100%. */
  weight: number;
  kind: "scale" | "points";
  /** Hundredths of a point, for points criteria. */
  maxPoints: number | null;
};

export type ActivityInput = {
  criteria: CriterionSpec[];
  /** Hundredths: 0–500 for scale criteria, 0–maxPoints for points criteria; null when not graded. */
  values: Record<string, number | null | undefined>;
  late: boolean;
  notSubmitted: boolean;
  /** The activity does not count toward this student's group average. */
  exempt?: boolean;
  requiresOnTime: boolean;
};

export type ActivityGrade =
  | { state: "pending" }
  | { state: "exempt" }
  | { state: "graded"; grade: Ratio; reason?: "late" | "not-submitted" };

const FIVE = Ratio.of(5);
const FULL = Ratio.of(10_000);

/** A criterion's value on the 0–5 scale. Values outside the criterion's range are a bug upstream. */
function criterionGrade(spec: CriterionSpec, value: number): Ratio {
  const max = spec.kind === "scale" ? 500 : spec.maxPoints;
  if (!max) throw new RangeError(`Criterion ${spec.id} is graded by points but has no total`);
  if (!Number.isInteger(value) || value < 0 || value > max) throw new RangeError(`Value ${value} out of range for ${spec.id}`);
  if (spec.kind === "scale") return Ratio.of(value, 100);
  return Ratio.of(value, max).mul(FIVE);
}

export function activityGrade(input: ActivityInput): ActivityGrade {
  // Exempt wins over everything else; the criteria and marks are kept, so removing it brings the grade back.
  if (input.exempt) return { state: "exempt" };
  if (input.notSubmitted) return { state: "graded", grade: Ratio.zero(), reason: "not-submitted" };
  // A late submission on an activity that requires on-time delivery is worth 0.
  if (input.late && input.requiresOnTime) return { state: "graded", grade: Ratio.zero(), reason: "late" };
  if (!input.criteria.some((c) => input.values[c.id] != null)) return { state: "pending" };

  let total = Ratio.zero();
  for (const spec of input.criteria) {
    const value = input.values[spec.id];
    // Once anything is graded, an empty criterion counts as 0 (ADR 0003).
    if (value == null) continue;
    total = total.add(criterionGrade(spec, value).mul(Ratio.of(spec.weight).div(FULL)));
  }
  return { state: "graded", grade: total };
}
