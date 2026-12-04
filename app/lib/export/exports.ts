import type { OutCell, OutSheet } from "./xlsx-write";

/**
 * The export files, built in the browser from the gradebook data. Grades
 * arrive already rounded half-up to 2 decimals (ADR 0001); rows keep the
 * MATR43 roster order; withdrawn students are never in the gradebook.
 */

export type ExportBook = {
  periods: {
    id: string;
    name: string;
    weight: number;
    categories: { id: string; name: string; weight: number; kind?: "group" | "single"; activities: { id: string; name: string; published: boolean; criteria?: { id: string; name: string }[] }[] }[];
  }[];
  rows: {
    code: string;
    name: string;
    activities: Record<string, string | null>;
    categories: Record<string, { grade: string | null; complete: boolean }>;
    periods: Record<string, { grade: string | null; complete: boolean }>;
    current: { points: string };
    bonus: number;
    final: { grade: string; complete: boolean };
    attendance: { failed: boolean; unexcused: number; planned: number };
    /** Activities that do not count for this student (Exempt, «No cuenta»). */
    exempt?: string[];
    values?: Record<string, number>;
    marks?: Record<string, { late: boolean; notSubmitted: boolean; exempt?: boolean; feedback: string }>;
  }[];
};

const num = (fixed: string | null): OutCell => (fixed === null ? null : Number(fixed));
const EXEMPT_TEXT = "No cuenta";

/** How many students still have something Pending behind this export (ADR 0003: warn, don't block). */
export function pendingIn(book: ExportBook, periodId?: string): number {
  return book.rows.filter((r) => (periodId ? !r.periods[periodId]?.complete : !r.final.complete)).length;
}

/**
 * One grading period, ready to report: code and grade. A period partly graded counts what is missing as 0
 * (the grade shown in the Sábana); with nothing graded at all the cell stays empty, never a silent 0 (ADR 0003).
 */
export function periodSheet(book: ExportBook, periodId: string): OutSheet[] {
  const period = book.periods.find((p) => p.id === periodId);
  return [
    {
      name: period?.name ?? "Corte",
      rows: [["Código", "Nota"], ...book.rows.map((r) => [r.code, num(r.periods[periodId]?.grade ?? null)])],
    },
  ];
}

/** Final grades, ready to report: code, grade and the attendance failure flag (the grade is still reported). */
export function finalSheet(book: ExportBook): OutSheet[] {
  return [
    {
      name: "Definitivas",
      rows: [
        ["Código", "Definitiva", "Pérdida por inasistencia"],
        ...book.rows.map((r) => [r.code, num(r.final.grade), r.attendance.failed ? `Sí (${r.attendance.unexcused} de ${r.attendance.planned})` : "No"]),
      ],
    },
  ];
}

/** The whole Gradebook as a backup: a summary sheet plus one sheet per activity with its criteria. */
export function gradebookSheets(book: ExportBook): OutSheet[] {
  const activities = book.periods.flatMap((p) => p.categories.flatMap((c) => c.activities));
  const summaryHeader: OutCell[] = ["Código", "Nombre"];
  for (const p of book.periods) {
    for (const c of p.categories) {
      for (const a of c.activities) summaryHeader.push(a.name);
      if (c.kind !== "single") summaryHeader.push(`${c.name} (promedio)`);
    }
    summaryHeader.push(p.name);
  }
  summaryHeader.push("Acumulado", "Puntos ganados", "Definitiva", "Pérdida por inasistencia");
  const summary: OutSheet = {
    name: "Sábana",
    rows: [
      summaryHeader,
      ...book.rows.map((r) => {
        const row: OutCell[] = [r.code, r.name];
        for (const p of book.periods) {
          for (const c of p.categories) {
            for (const a of c.activities) row.push(r.exempt?.includes(a.id) ? EXEMPT_TEXT : num(r.activities[a.id] ?? null));
            if (c.kind !== "single") row.push(num(r.categories[c.id]?.grade ?? null));
          }
          row.push(num(r.periods[p.id]?.grade ?? null));
        }
        row.push(num(r.current.points), r.bonus > 0 ? r.bonus / 1000 : null, num(r.final.grade), r.attendance.failed ? "Sí" : "No");
        return row;
      }),
    ],
  };
  const perActivity = activities.map((a) => ({
    name: a.name,
    rows: [
      ["Código", "Nombre", ...(a.criteria ?? []).map((c) => c.name), "Tarde", "No entregó", "No cuenta", "Nota", "Observación"],
      ...book.rows.map((r) => {
        const mark = r.marks?.[a.id];
        return [
          r.code,
          r.name,
          // Criterion values as entered (0–5, or points), as numbers.
          ...(a.criteria ?? []).map((c) => (r.values?.[c.id] === undefined ? null : r.values[c.id] / 100)),
          mark?.late ? "Sí" : null,
          mark?.notSubmitted ? "Sí" : null,
          mark?.exempt ? "Sí" : null,
          mark?.exempt ? EXEMPT_TEXT : num(r.activities[a.id] ?? null),
          mark?.feedback || null,
        ];
      }),
    ],
  }));
  return [summary, ...perActivity];
}
