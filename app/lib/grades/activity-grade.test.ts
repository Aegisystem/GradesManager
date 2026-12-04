import { describe, expect, it } from "vitest";

import { activityGrade, type CriterionSpec } from "./activity-grade";

// Avance 1 of the teacher's 2026B plan: six criteria, all 0–5.
const AVANCE: CriterionSpec[] = [
  { id: "contexto", weight: 500, kind: "scale", maxPoints: null },
  { id: "hu", weight: 1000, kind: "scale", maxPoints: null },
  { id: "diagramas", weight: 5000, kind: "scale", maxPoints: null },
  { id: "mockups", weight: 500, kind: "scale", maxPoints: null },
  { id: "nofuncionales", weight: 1000, kind: "scale", maxPoints: null },
  { id: "presentacion", weight: 2000, kind: "scale", maxPoints: null },
];

// Parcial 2: theory in points (10) weighted 25%, practice 0–5 weighted 75%.
const PARCIAL: CriterionSpec[] = [
  { id: "teorico", weight: 2500, kind: "points", maxPoints: 1000 },
  { id: "practico", weight: 7500, kind: "scale", maxPoints: null },
];

const base = { late: false, notSubmitted: false, requiresOnTime: true };
const grade = (criteria: CriterionSpec[], values: Record<string, number | null>, extra = {}) =>
  activityGrade({ criteria, values, ...base, ...extra });

describe("activityGrade", () => {
  it("leaves an Exempt activity out, whatever its criteria and marks say", () => {
    expect(grade(AVANCE, { contexto: 350 }, { exempt: true })).toEqual({ state: "exempt" });
    expect(grade(AVANCE, {}, { exempt: true, notSubmitted: true })).toEqual({ state: "exempt" });
  });

  it("is the weighted sum of criterion grades", () => {
    // 3.5·0.05 + 4.5·0.10 + 4·0.50 + 0·0.05 + 5·0.10 + 5·0.20 = 4.125
    const g = grade(AVANCE, { contexto: 350, hu: 450, diagramas: 400, mockups: 0, nofuncionales: 500, presentacion: 500 });
    expect(g.state).toBe("graded");
    if (g.state === "graded") {
      expect(g.grade.toString()).toBe("33/8");
      expect(g.grade.toFixed(2)).toBe("4.13");
    }
  });

  it("converts points to the 0–5 scale", () => {
    // Theory 2.25/10 → 1.125; practice 2.0. 1.125·0.25 + 2·0.75 = 1.78125
    const g = grade(PARCIAL, { teorico: 225, practico: 200 });
    expect(g.state === "graded" && g.grade.toFixed(4)).toBe("1.7813");
  });

  it("is Pending while no criterion is graded", () => {
    expect(grade(AVANCE, {})).toEqual({ state: "pending" });
    expect(grade(AVANCE, { contexto: null, hu: null })).toEqual({ state: "pending" });
  });

  it("counts empty criteria as 0 once one criterion is graded", () => {
    const g = grade(AVANCE, { diagramas: 500 });
    expect(g.state === "graded" && g.grade.toFixed(2)).toBe("2.50");
  });

  it("is 0 when the student did not submit, whatever the criteria say", () => {
    const g = grade(AVANCE, { diagramas: 500 }, { notSubmitted: true });
    expect(g).toMatchObject({ state: "graded", reason: "not-submitted" });
    expect(g.state === "graded" && g.grade.toFixed(2)).toBe("0.00");
  });

  it("is 0 for a late submission only when the activity requires on-time delivery", () => {
    const values = { teorico: 1000, practico: 500 };
    const late = grade(PARCIAL, values, { late: true });
    expect(late).toMatchObject({ state: "graded", reason: "late" });
    expect(late.state === "graded" && late.grade.toFixed(2)).toBe("0.00");
    const allowed = grade(PARCIAL, values, { late: true, requiresOnTime: false });
    expect(allowed.state === "graded" && allowed.grade.toFixed(2)).toBe("5.00");
  });

  it("gives Not Submitted precedence over Late", () => {
    expect(grade(PARCIAL, { practico: 500 }, { notSubmitted: true, late: true })).toMatchObject({ reason: "not-submitted" });
  });

  it("is 0 for a late submission even with nothing graded", () => {
    expect(grade(PARCIAL, {}, { late: true })).toMatchObject({ state: "graded", reason: "late" });
  });

  it("is Pending for an activity with no criteria", () => {
    expect(grade([], {})).toEqual({ state: "pending" });
  });

  it("uses the weights as given when a draft rubric does not add up to 100%", () => {
    const g = grade([{ id: "a", weight: 5000, kind: "scale", maxPoints: null }], { a: 500 });
    expect(g.state === "graded" && g.grade.toFixed(2)).toBe("2.50");
  });

  it("refuses values outside the criterion's range and points criteria without a total", () => {
    expect(() => grade(PARCIAL, { practico: 501 })).toThrow(RangeError);
    expect(() => grade(PARCIAL, { teorico: 1001 })).toThrow(RangeError);
    expect(() => grade(PARCIAL, { practico: -1 })).toThrow(RangeError);
    expect(() => grade([{ id: "p", weight: 10000, kind: "points", maxPoints: null }], { p: 100 })).toThrow(RangeError);
  });

  it("rounds 2.995 up, not down", () => {
    // 2.99·0.5 + 3.00·0.5 = 2.995 exactly.
    const half = [
      { id: "a", weight: 5000, kind: "scale" as const, maxPoints: null },
      { id: "b", weight: 5000, kind: "scale" as const, maxPoints: null },
    ];
    const g = grade(half, { a: 299, b: 300 });
    expect(g.state === "graded" && g.grade.toFixed(2)).toBe("3.00");
  });
});
