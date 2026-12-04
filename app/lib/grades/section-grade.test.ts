import { describe, expect, it } from "vitest";

import { Ratio } from "./ratio";
import { EXEMPT, neededToPass, sectionGrade, withBonus, type PlanShape } from "./section-grade";

// Corte 1: Parciales 30 % (two exams), Talleres 20 % (four workshops). Corte 2: Proyecto 50 % (one delivery).
const plan: PlanShape = {
  periods: [
    {
      id: "c1",
      categories: [
        { id: "parciales", weight: 3000, activityIds: ["p1", "p2"] },
        { id: "talleres", weight: 2000, activityIds: ["t1", "t2", "t3", "t4"] },
      ],
    },
    { id: "c2", categories: [{ id: "proyecto", weight: 5000, activityIds: ["e1"] }] },
  ],
};
const g = (n: number, d = 1) => Ratio.of(n, d);

describe("sectionGrade", () => {
  it("starts with nothing accumulated and all the weight open", () => {
    const s = sectionGrade(plan, {});
    expect(s.points.toFixed(2)).toBe("0.00");
    expect(s.evaluated.equals(Ratio.zero())).toBe(true);
    expect(s.open.equals(g(1))).toBe(true);
    expect(s.complete).toBe(false);
    expect(s.categories.get("parciales")).toEqual({ grade: null, counted: 0, total: 2 });
    expect(s.periods.get("c1")?.grade).toBeNull();
  });

  it("gives each activity an equal share of its category's weight", () => {
    // p1 = 4 → 30 % × 4 / 2 = 0.6 points, 15 % evaluated.
    const s = sectionGrade(plan, { p1: g(4) });
    expect(s.points.toFixed(2)).toBe("0.60");
    expect(s.evaluated.equals(g(15, 100))).toBe(true);
    expect(s.open.equals(g(85, 100))).toBe(true);
    // Like the period and final grades, the category counts what is missing as 0 so far: (4 + 0) / 2.
    expect(s.categories.get("parciales")?.grade?.toFixed(2)).toBe("2.00");
    // Corte 1 weighs 50 %: 0.6 points of it are a 1.20 for the period so far.
    expect(s.periods.get("c1")?.grade?.toFixed(2)).toBe("1.20");
    expect(s.periods.get("c1")?.complete).toBe(false);
  });

  it("does not count Pending or unpublished activities: the caller leaves them out", () => {
    const s = sectionGrade(plan, { p1: g(4), p2: null, t1: undefined });
    expect(s.points.toFixed(2)).toBe("0.60");
    expect(s.categories.get("parciales")).toMatchObject({ counted: 1, total: 2 });
  });

  it("averages a group over the activities that count for this student: an Exempt one leaves it", () => {
    // Talleres 20 %: t4 does not count for this student, so each of t1–t3 carries 20 % / 3.
    const s = sectionGrade(plan, { t1: g(5), t2: g(4), t3: g(3), t4: EXEMPT });
    expect(s.categories.get("talleres")).toMatchObject({ counted: 3, total: 3 });
    expect(s.categories.get("talleres")?.grade?.toFixed(2)).toBe("4.00");
    // 0.2 × (5 + 4 + 3) / 3 = 0.80 points, and the whole 20 % is evaluated.
    expect(s.points.toFixed(2)).toBe("0.80");
    expect(s.evaluated.equals(g(20, 100))).toBe(true);
    // Every activity of a period counted or Exempt: the period is complete once the others are in.
    const all = sectionGrade(plan, { p1: g(4), p2: g(3), t1: g(5), t2: g(4), t3: g(3), t4: EXEMPT, e1: g(45, 10) });
    expect(all.complete).toBe(true);
    expect(all.periods.get("c1")?.complete).toBe(true);
  });

  it("still counts a Pending activity in a group as open next to an Exempt one", () => {
    const s = sectionGrade(plan, { t1: g(5), t2: null, t4: EXEMPT });
    // Three activities count; one is graded: (5 + 0 + 0) / 3.
    expect(s.categories.get("talleres")).toMatchObject({ counted: 1, total: 3 });
    expect(s.categories.get("talleres")?.grade?.toFixed(2)).toBe("1.67");
    expect(s.open.equals(g(1).sub(g(20, 300)))).toBe(true);
  });

  it("averages a category and weighs the final grade exactly", () => {
    const all = { p1: g(4), p2: g(3), t1: g(5), t2: g(4), t3: g(3), t4: g(2), e1: g(45, 10) };
    const s = sectionGrade(plan, all);
    // 0.3 × 3.5 + 0.2 × 3.5 + 0.5 × 4.5 = 1.05 + 0.7 + 2.25 = 4.00
    expect(s.points.toFixed(2)).toBe("4.00");
    expect(s.complete).toBe(true);
    expect(s.open.equals(Ratio.zero())).toBe(true);
    expect(s.categories.get("talleres")?.grade?.toFixed(2)).toBe("3.50");
    // Corte 1: (1.05 + 0.7) / 0.5 = 3.50; Corte 2: 4.50.
    expect(s.periods.get("c1")).toMatchObject({ weight: 5000, complete: true });
    expect(s.periods.get("c1")?.grade?.toFixed(2)).toBe("3.50");
    expect(s.periods.get("c2")?.grade?.toFixed(2)).toBe("4.50");
  });

  it("rounds only at the end, half-up: 2.995 passes as 3.00", () => {
    // Proyecto 50 % alone decides: everything else 2.99, project 3.00 → 0.5 × 2.99 + 0.5 × 3 = 2.995.
    const s = sectionGrade(plan, {
      p1: g(299, 100),
      p2: g(299, 100),
      t1: g(299, 100),
      t2: g(299, 100),
      t3: g(299, 100),
      t4: g(299, 100),
      e1: g(3),
    });
    expect(s.points.equals(g(2995, 1000))).toBe(true);
    expect(s.points.toFixed(2)).toBe("3.00");
  });

  it("keeps the weight of a category with no activities yet open", () => {
    const withEmpty: PlanShape = {
      periods: [
        { id: "c1", categories: [{ id: "a", weight: 6000, activityIds: ["x"] }] },
        { id: "c2", categories: [{ id: "b", weight: 4000, activityIds: [] }] },
        { id: "c3", categories: [] },
      ],
    };
    const s = sectionGrade(withEmpty, { x: g(5) });
    expect(s.points.toFixed(2)).toBe("3.00");
    expect(s.open.equals(g(4, 10))).toBe(true);
    expect(s.complete).toBe(false);
    expect(s.categories.get("b")).toEqual({ grade: null, counted: 0, total: 0 });
    expect(s.periods.get("c2")).toMatchObject({ grade: null, complete: false });
    expect(s.periods.get("c3")).toMatchObject({ weight: 0, grade: null });
  });

  it("knows when the plan stops adding up to 100 %, and never calls that complete", () => {
    const reweighted: PlanShape = {
      periods: [
        { id: "c1", categories: [{ id: "a", weight: 5000, activityIds: ["x"] }, { id: "b", weight: 4000, activityIds: [] }] },
      ],
    };
    const s = sectionGrade(reweighted, { x: g(3) });
    expect(s.planComplete).toBe(false);
    // Open is what is left of the plan's own 90 %, not of 100 %.
    expect(s.open.equals(g(4, 10))).toBe(true);
    expect(neededToPass(s.points, s.open, s.planComplete)).toEqual({ state: "unknown" });
    const over: PlanShape = { periods: [{ id: "c1", categories: [{ id: "a", weight: 12000, activityIds: ["x"] }] }] };
    expect(sectionGrade(over, { x: g(5) })).toMatchObject({ planComplete: false, complete: false });
  });
});

describe("neededToPass", () => {
  it("asks for the average on the open weight that makes the final grade round to 3.00, rounded up", () => {
    // 1.5 points with 50 % open: (2.995 − 1.5) / 0.5 = 2.99.
    expect(neededToPass(g(15, 10), g(1, 2))).toEqual({ state: "needs", average: "2.99" });
    // Nothing evaluated yet: 2.995 rounds up to 3.00.
    expect(neededToPass(Ratio.zero(), g(1))).toEqual({ state: "needs", average: "3.00" });
    // 1 point with 60 % open: 1.995 / 0.6 = 3.325 → 3.33.
    expect(neededToPass(g(1), g(6, 10))).toEqual({ state: "needs", average: "3.33" });
  });

  it("says when 3.00 is already reached, no longer reachable, or decided", () => {
    expect(neededToPass(g(2995, 1000), g(1, 2))).toEqual({ state: "reached" });
    // 0.5 points with 40 % open would need 6.24.
    expect(neededToPass(g(1, 2), g(4, 10))).toEqual({ state: "unreachable" });
    expect(neededToPass(g(2), Ratio.zero())).toEqual({ state: "unreachable" });
    // Exactly 5.00 needed is still reachable.
    expect(neededToPass(g(1995, 1000), g(1, 5))).toEqual({ state: "needs", average: "5.00" });
  });
});

describe("withBonus", () => {
  it("adds bonus points to the final grade and never goes above 5.0", () => {
    expect(withBonus(g(42, 10), 300).toFixed(2)).toBe("4.50");
    expect(withBonus(g(48, 10), 500).toFixed(2)).toBe("5.00");
    // Thousandths count before the final rounding: 4.4158 + 0.017 = 4.4328 → 4.43.
    expect(withBonus(g(44158, 10000), 17).toFixed(2)).toBe("4.43");
    expect(withBonus(g(5), 0).toFixed(2)).toBe("5.00");
    expect(withBonus(Ratio.zero(), 0).toFixed(2)).toBe("0.00");
  });
});
