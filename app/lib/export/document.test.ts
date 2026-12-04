import { describe, expect, it } from "vitest";

import { BOOK, SECTION } from "~/test/export-book";
import { activityDoc, finalDoc, gradebookDoc, pendingIn, periodDoc, studentDoc, type DocTable, type ExportDoc, type StudentGrades } from "./document";

const labels = (t: DocTable) => t.columns.map((c) => c.label);

/** Every row fills every column, and every band spans exactly the columns. */
function expectWellFormed(doc: ExportDoc) {
  for (const t of [...doc.pdf, ...doc.excel]) {
    for (const row of t.rows) expect(row).toHaveLength(t.columns.length);
    for (const band of t.bands ?? []) expect(band.reduce((n, b) => n + b.span, 0)).toBe(t.columns.length);
  }
}

describe("export documents", () => {
  it("counts students with something Pending, per period or overall", () => {
    expect(pendingIn(BOOK, "c1")).toBe(1);
    expect(pendingIn(BOOK)).toBe(2);
  });

  it("reports a period with each part of the plan and the period grade", () => {
    const doc = periodDoc(BOOK, SECTION, "c1");
    expectWellFormed(doc);
    const [table] = doc.excel;
    expect(doc.title).toBe("Notas del Corte 1");
    expect(doc.fileName).toBe("ISI-301-Gr01-2026B-Corte 1");
    expect(doc.orientation).toBe("portrait");
    expect(labels(table)).toEqual(["N.º", "Código", "Estudiante", "Talleres", "Parcial 1", "Corte 1"]);
    expect(table.rows[0]).toEqual([{ v: 1, tone: "muted", format: "int" }, "2220270001", "Ana Prueba", { v: 4.2 }, { v: 3 }, { v: 3.8, strong: true }]);
    expect(table.rows[1].slice(3)).toEqual([{ v: 1, incomplete: true }, { v: 2.5 }, { v: 1.5, strong: true, incomplete: true }]);
    expect(doc.warnings).toEqual(["1 estudiante tiene notas pendientes: cuentan como 0 o quedan sin nota."]);
    expect(table.legend).toEqual(["* Faltan notas: lo que falta cuenta como 0 hasta que se califique."]);
  });

  it("warns when the plan does not add up to 100 %", () => {
    const doc = periodDoc({ ...BOOK, planTotal: 9000 }, SECTION, "c1");
    expect(doc.warnings[0]).toMatch(/^El plan de evaluación suma 90\u00a0%/);
  });

  it("lists final grades with bonus points, failing grades and attendance failure", () => {
    const doc = finalDoc(BOOK, SECTION);
    expectWellFormed(doc);
    const [table] = doc.pdf;
    // Corte 3 has nothing in it, so it has no column.
    expect(labels(table)).toEqual(["N.º", "Código", "Estudiante", "Corte 1", "Corte 2", "Puntos", "Definitiva", "Pérdida por"]);
    expect(table.rows[0].slice(5)).toEqual([{ v: 0.017, format: "bonus" }, { v: 1.16, strong: true, incomplete: true, tone: "alert" }, "No"]);
    expect(table.rows[1].slice(5)).toEqual([null, { v: 0.45, strong: true, incomplete: true, tone: "alert" }, { v: "Sí (7 de 32)", tone: "alert" }]);
    expect(table.legend).toContain("— Sin nota todavía.");
    expect(doc.signature).toBe(true);
  });

  it("shows one activity with its rubric, marks, grade and feedback", () => {
    const doc = activityDoc(BOOK, SECTION, "t1");
    expectWellFormed(doc);
    const [table] = doc.excel;
    expect(labels(table)).toEqual(["N.º", "Código", "Estudiante", "Diagrama", "Pruebas", "Tarde", "No", "No", "Nota", "Observación"]);
    expect(table.columns.map((c) => c.sub ?? "")).toEqual(["", "", "", "60\u00a0% · 0–5", "40\u00a0% · /10", "", "entregó", "cuenta", "", ""]);
    expect(table.rows[0].slice(3)).toEqual([4.5, 8, "Sí", null, null, { v: 4.2, strong: true }, "Buen trabajo"]);
    expect(table.rows[1].slice(3)).toEqual([null, null, null, null, null, { v: "Pendiente", tone: "muted" }, null]);
    expect(doc.facts[0]).toBe("Talleres (20\u00a0%) · Corte 1");
    expect(doc.warnings).toEqual(["1 estudiante sigue pendiente."]);
  });

  it("marks an activity that does not count for a student, and does not call it Pending", () => {
    const doc = activityDoc(BOOK, SECTION, "t2");
    const [table] = doc.excel;
    expect(table.rows[0].slice(-3)).toEqual(["Sí", { v: "No cuenta", tone: "muted" }, null]);
    expect(doc.warnings).toEqual([]);
  });

  it("leaves out «No cuenta» for an activity that stands alone", () => {
    const doc = activityDoc(BOOK, SECTION, "f1");
    const [table] = doc.excel;
    expect(labels(table)).not.toContain("No cuenta");
    expect(table.columns.filter((c) => c.sub === "cuenta")).toEqual([]);
    expect(table.legend).toEqual([]);
    expect(doc.facts[1]).toBe("Sin publicar: los estudiantes aún no ven estas notas");
  });

  it("splits the Sábana into a summary and a page per period in PDF, and a sheet per activity in Excel", () => {
    const doc = gradebookDoc(BOOK, SECTION);
    expectWellFormed(doc);
    expect(doc.pdf.map((t) => t.heading)).toEqual(["Resumen", "Corte 1 · 30\u00a0%", "Corte 2 · 70\u00a0%"]);
    expect(doc.excel.map((t) => t.name)).toEqual(["Sábana", "Taller 1", "Taller 2", "Parcial 1", "Final"]);
    const [sheet] = doc.excel;
    expect(sheet.bands?.[0].map((b) => b.label)).toEqual(["", "Corte 1 · 30\u00a0%", "Corte 2 · 70\u00a0%", ""]);
    // The exempt activity reads «No cuenta» in the student's row.
    expect(sheet.rows[0][labels(sheet).indexOf("Taller 2")]).toEqual({ v: "No cuenta", tone: "muted" });
    const detail = doc.pdf[1];
    expect(labels(detail)).toEqual(["N.º", "Estudiante", "Taller 1", "Taller 2", "Promedio", "Parcial 1", "Corte 1"]);
    expect(detail.fixed).toBe(2);
  });

  it("refuses an activity or a period that is not in the plan", () => {
    expect(() => activityDoc(BOOK, SECTION, "nope")).toThrow(RangeError);
    expect(() => periodDoc(BOOK, SECTION, "nope")).toThrow(RangeError);
  });

  it("gives a student their own published grades, feedback and criteria", () => {
    const mine: StudentGrades = {
      name: "ANA PRUEBA",
      current: { points: "1.14", evaluatedPercent: 30 },
      attendance: { failed: true, unexcused: 7, allowed: 6, planned: 32 },
      bonus: [{ amount: 17 }],
      activities: [
        {
          name: "Taller 1",
          category: "Talleres",
          standaloneWeight: null,
          period: "Corte 1",
          feedback: "Buen trabajo",
          grade: { state: "graded", fixed: "4.20" },
          criteria: [{ name: "Diagrama", weight: 6000, shown: "4,5 de 5" }],
        },
        { name: "Taller 2", category: "Talleres", standaloneWeight: null, period: "Corte 1", feedback: "", grade: { state: "exempt" }, criteria: [] },
        {
          name: "Parcial 1",
          category: "Parcial 1",
          standaloneWeight: 1000,
          period: "Corte 1",
          feedback: "",
          grade: { state: "graded", fixed: "0.00", reason: "not-submitted" },
          criteria: [],
        },
      ],
    };
    const doc = studentDoc(mine, SECTION);
    expectWellFormed(doc);
    expect(doc.title).toBe("Notas de Ana Prueba");
    expect(doc.fileName).toBe("ISI-301-Gr01-2026B-notas-Ana Prueba");
    expect(doc.facts).toEqual([
      "Acumulado: 1,14 de 5,00 · 30\u00a0% evaluado",
      "Incluye +0,017 en puntos ganados",
      "7 de 6 inasistencias permitidas",
      "Solo notas publicadas",
    ]);
    expect(doc.warnings).toEqual(["Pérdida por inasistencia: superó el 20\u00a0% de las sesiones."]);
    const [grades, criteria] = doc.excel;
    expect(grades.rows).toEqual([
      ["Corte 1", "Taller 1", "Talleres", { v: 4.2, strong: true }, "Buen trabajo"],
      ["Corte 1", "Taller 2", "Talleres", { v: "No cuenta", tone: "muted" }, null],
      ["Corte 1", "Parcial 1", "10\u00a0% de la nota", { v: 0, strong: true }, "No entregó: vale 0."],
    ]);
    expect(criteria.rows).toEqual([["Taller 1", "Diagrama", "60\u00a0%", "4,5 de 5"]]);
    expect(doc.pdf.map((t) => t.newPage ?? false)).toEqual([false, false]);
  });

  it("leaves out the criteria table when nothing has criteria", () => {
    const doc = studentDoc(
      { name: "BRUNO ENSAYO", current: { points: "0.00", evaluatedPercent: 0 }, attendance: { failed: false, unexcused: 0, allowed: 0, planned: 0 }, bonus: [], activities: [] },
      SECTION,
    );
    expect(doc.excel.map((t) => t.name)).toEqual(["Notas"]);
    expect(doc.facts).toEqual(["Acumulado: 0,00 de 5,00 · 0\u00a0% evaluado", "Solo notas publicadas"]);
  });
});
