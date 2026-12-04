import { displayName } from "~/lib/display-name";
import { formatBonus, formatGrade, valueInput } from "~/lib/grades/grade-input";
import { formatPercent } from "~/lib/plan/weights";

/**
 * The export documents, built in the browser from the gradebook data and
 * written to Excel (xlsx-write.ts) or PDF (pdf-write.ts) from the same model,
 * so both files say the same thing. Grades arrive already rounded half-up to
 * 2 decimals (ADR 0001); rows keep the MATR43 roster order; withdrawn
 * students are never in the gradebook.
 */

export type ExportBook = {
  periods: {
    id: string;
    name: string;
    weight: number;
    categories: {
      id: string;
      name: string;
      weight: number;
      kind?: "group" | "single";
      activities: {
        id: string;
        name: string;
        published: boolean;
        criteria?: { id: string; name: string; weight?: number; kind?: "scale" | "points"; maxPoints?: number | null }[];
      }[];
    }[];
  }[];
  planTotal?: number;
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

export type SectionInfo = { subjectCode: string; subjectName: string; sectionNumber: string; termCode: string; teacherName: string | null };

export type Tone = "alert" | "muted";
/**
 * A number is a grade or a value shown with 2 decimals, unless `format` says otherwise: "int" for counts,
 * "bonus" for bonus points (up to 3 decimals, with a plus sign). Null is "no grade": empty in Excel, a dash in PDF.
 */
export type RichCell = { v: string | number | null; tone?: Tone; strong?: boolean; incomplete?: boolean; format?: "int" | "bonus" };
export type Cell = string | number | null | RichCell;
export type Column = {
  label: string;
  /** A second header line: a weight, a scale. */
  sub?: string;
  align?: "left" | "right" | "center";
  /** In Excel character widths; the PDF shares the page in the same proportions. */
  width: number;
  /** The column the document is about (the period grade, the final grade). */
  strong?: boolean;
};
/** A header row above the column labels; spans add up to the number of columns. */
export type Band = { label: string; span: number }[];
export type DocTable = {
  /** The sheet's name in Excel. */
  name: string;
  /** A heading above the table in the PDF, when a document has several. */
  heading?: string;
  /** In the PDF, starts on a page of its own (each period of the Sábana). */
  newPage?: boolean;
  bands?: Band[];
  columns: Column[];
  rows: Cell[][];
  legend?: string[];
  /** Leading columns that identify the student: frozen in Excel, repeated when a PDF table splits across pages. */
  fixed: number;
};
export type ExportDoc = {
  fileName: string;
  title: string;
  section: SectionInfo;
  facts: string[];
  warnings: string[];
  orientation: "portrait" | "landscape";
  /** What the PDF shows, in order. */
  pdf: DocTable[];
  /** The Excel sheets, in order. Usually the same as `pdf`. */
  excel: DocTable[];
  /** A line for the teacher's signature at the end of the PDF. */
  signature: boolean;
};

type Row = ExportBook["rows"][number];
type Category = ExportBook["periods"][number]["categories"][number];
type Activity = Category["activities"][number];

const NUMBER: Column = { label: "N.º", align: "right", width: 5 };
const CODE: Column = { label: "Código", width: 13 };
const NAME: Column = { label: "Estudiante", width: 34 };
const grade = (label: string, sub?: string, strong = false): Column => ({ label, sub, align: "right", width: 10, strong });

const INCOMPLETE_LEGEND = "* Faltan notas: lo que falta cuenta como 0 hasta que se califique.";
const EMPTY_LEGEND = "— Sin nota todavía.";

function gradeCell(fixed: string | null, opts: { incomplete?: boolean; strong?: boolean; failing?: boolean } = {}): RichCell {
  if (fixed === null) return { v: null };
  return {
    v: Number(fixed),
    ...(opts.strong ? { strong: true } : {}),
    ...(opts.incomplete ? { incomplete: true } : {}),
    ...(opts.failing && Number(fixed) < 3 ? { tone: "alert" as const } : {}),
  };
}

const counter = (i: number): RichCell => ({ v: i + 1, tone: "muted", format: "int" });
const who = (r: Row, i: number): Cell[] => [counter(i), r.code, displayName(r.name)];
const bonusCell = (r: Row): Cell => (r.bonus > 0 ? { v: r.bonus / 1000, format: "bonus" } : null);
const isSingle = (c: Category) => c.kind === "single" && c.activities.length === 1;

/** How many students still have something Pending behind this export (ADR 0003: warn, don't block). */
export function pendingIn(book: ExportBook, periodId?: string): number {
  return book.rows.filter((r) => (periodId ? !r.periods[periodId]?.complete : !r.final.complete)).length;
}

function commonWarnings(book: ExportBook, pending: number): string[] {
  const out: string[] = [];
  if (book.planTotal !== undefined && book.planTotal !== 10000) {
    out.push(`El plan de evaluación suma ${formatPercent(book.planTotal)}, no 100 %: estas notas no son confiables hasta que se ajuste.`);
  }
  if (pending > 0) {
    out.push(`${pending} ${pending === 1 ? "estudiante tiene" : "estudiantes tienen"} notas pendientes: cuentan como 0 o quedan sin nota.`);
  }
  return out;
}

const students = (n: number) => `${n} ${n === 1 ? "estudiante" : "estudiantes"}`;
const baseName = (s: SectionInfo) => `${s.subjectCode}-Gr${s.sectionNumber}-${s.termCode}`;

function legendFor(rows: Cell[][]): string[] {
  const cells = rows.flat().filter((c): c is RichCell => typeof c === "object" && c !== null);
  return [...(cells.some((c) => c.v === null) ? [EMPTY_LEGEND] : []), ...(cells.some((c) => c.incomplete) ? [INCOMPLETE_LEGEND] : [])];
}

/** One grading period, ready to report: each item of the plan in it and the period's grade. */
export function periodDoc(book: ExportBook, section: SectionInfo, periodId: string): ExportDoc {
  const period = book.periods.find((p) => p.id === periodId);
  if (!period) throw new RangeError(`No period ${periodId}`);
  const columns: Column[] = [
    NUMBER,
    CODE,
    NAME,
    ...period.categories.map((c) => grade(isSingle(c) ? c.activities[0].name : c.name, formatPercent(c.weight))),
    grade(period.name, formatPercent(period.weight), true),
  ];
  const rows = book.rows.map((r, i) => [
    ...who(r, i),
    ...period.categories.map((c) =>
      isSingle(c) ? gradeCell(r.activities[c.activities[0].id] ?? null) : gradeCell(r.categories[c.id]?.grade ?? null, { incomplete: !r.categories[c.id]?.complete }),
    ),
    gradeCell(r.periods[period.id]?.grade ?? null, { incomplete: !r.periods[period.id]?.complete, strong: true }),
  ]);
  const table: DocTable = { name: period.name, columns, rows, legend: legendFor(rows), fixed: 3 };
  return {
    fileName: `${baseName(section)}-${period.name}`,
    title: `Notas del ${period.name}`,
    section,
    facts: [`${period.name}: ${formatPercent(period.weight)} de la nota`, students(book.rows.length)],
    warnings: commonWarnings(book, pendingIn(book, periodId)),
    orientation: columns.length > 9 ? "landscape" : "portrait",
    pdf: [table],
    excel: [table],
    signature: true,
  };
}

function attendanceCell(r: Row): Cell {
  return r.attendance.failed ? { v: `Sí (${r.attendance.unexcused} de ${r.attendance.planned})`, tone: "alert" } : "No";
}

function summaryTable(book: ExportBook, name: string, withCurrent: boolean): DocTable {
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const columns: Column[] = [
    NUMBER,
    CODE,
    NAME,
    ...periods.map((p) => grade(p.name, formatPercent(p.weight))),
    ...(withCurrent ? [grade("Acumulado", "publicado")] : []),
    grade("Puntos", "ganados"),
    grade("Definitiva", undefined, true),
    { label: "Pérdida por", sub: "inasistencia", width: 14 },
  ];
  const rows = book.rows.map((r, i) => [
    ...who(r, i),
    ...periods.map((p) => gradeCell(r.periods[p.id]?.grade ?? null, { incomplete: !r.periods[p.id]?.complete })),
    ...(withCurrent ? [gradeCell(r.current.points)] : []),
    bonusCell(r),
    gradeCell(r.final.grade, { incomplete: !r.final.complete, strong: true, failing: true }),
    attendanceCell(r),
  ]);
  return { name, columns, rows, legend: legendFor(rows), fixed: 3 };
}

/** Final grades, ready to report, with each period's grade and the attendance failure flag. */
export function finalDoc(book: ExportBook, section: SectionInfo): ExportDoc {
  const table = summaryTable(book, "Definitivas", false);
  return {
    fileName: `${baseName(section)}-definitivas`,
    title: "Definitivas",
    section,
    facts: [students(book.rows.length), "La definitiva incluye los puntos ganados; 3,00 o más aprueba."],
    warnings: commonWarnings(book, pendingIn(book)),
    orientation: table.columns.length > 9 ? "landscape" : "portrait",
    pdf: [table],
    excel: [table],
    signature: true,
  };
}

function locate(book: ExportBook, activityId: string) {
  for (const p of book.periods) for (const c of p.categories) for (const a of c.activities) if (a.id === activityId) return { period: p, category: c, activity: a };
  return undefined;
}

function scaleOf(c: NonNullable<Activity["criteria"]>[number]) {
  const weight = c.weight === undefined ? "" : formatPercent(c.weight);
  const scale = c.kind === "points" ? `/${valueInput(c.maxPoints ?? null)}` : c.kind === "scale" ? "0–5" : "";
  return [weight, scale].filter(Boolean).join(" · ");
}

function activityTable(book: ExportBook, activity: Activity, category: Category): DocTable {
  const criteria = activity.criteria ?? [];
  const inGroup = category.kind !== "single";
  const columns: Column[] = [
    NUMBER,
    CODE,
    NAME,
    ...criteria.map((c) => ({ label: c.name, sub: scaleOf(c), align: "right" as const, width: 11 })),
    { label: "Tarde", align: "center", width: 7 },
    { label: "No", sub: "entregó", align: "center", width: 8 },
    ...(inGroup ? [{ label: "No", sub: "cuenta", align: "center" as const, width: 8 }] : []),
    grade("Nota", undefined, true),
    { label: "Observación", width: 44 },
  ];
  const yes = (on: boolean | undefined): Cell => (on ? "Sí" : null);
  const rows = book.rows.map((r, i) => {
    const mark = r.marks?.[activity.id];
    const exempt = mark?.exempt || r.exempt?.includes(activity.id);
    const fixed = r.activities[activity.id] ?? null;
    return [
      ...who(r, i),
      // Criterion values as entered (0–5, or points).
      ...criteria.map((c): Cell => (r.values?.[c.id] === undefined ? null : r.values[c.id] / 100)),
      yes(mark?.late),
      yes(mark?.notSubmitted),
      ...(inGroup ? [yes(exempt)] : []),
      exempt ? { v: "No cuenta", tone: "muted" as const } : fixed === null ? { v: "Pendiente", tone: "muted" as const } : gradeCell(fixed, { strong: true }),
      mark?.feedback || null,
    ];
  });
  return { name: activity.name, columns, rows, legend: inGroup ? ["No cuenta: la actividad no entra en el promedio del grupo para ese estudiante."] : [], fixed: 3 };
}

/** One activity: each student's criteria, marks, grade and feedback. */
export function activityDoc(book: ExportBook, section: SectionInfo, activityId: string): ExportDoc {
  const found = locate(book, activityId);
  if (!found) throw new RangeError(`No activity ${activityId}`);
  const { period, category, activity } = found;
  const table = activityTable(book, activity, category);
  const pending = book.rows.filter((r) => r.activities[activity.id] == null && !r.exempt?.includes(activity.id)).length;
  return {
    fileName: `${baseName(section)}-${activity.name}`,
    title: activity.name,
    section,
    facts: [
      isSingle(category) ? `${period.name} · ${formatPercent(category.weight)} de la nota` : `${category.name} (${formatPercent(category.weight)}) · ${period.name}`,
      activity.published ? "Publicada: los estudiantes ven estas notas" : "Sin publicar: los estudiantes aún no ven estas notas",
      students(book.rows.length),
    ],
    warnings: pending > 0 ? [`${pending} ${pending === 1 ? "estudiante sigue" : "estudiantes siguen"} pendiente${pending === 1 ? "" : "s"}.`] : [],
    orientation: "landscape",
    pdf: [table],
    excel: [table],
    signature: false,
  };
}

/** One period in detail for the PDF Sábana: every activity, each group's average and the period's grade. */
function periodDetail(book: ExportBook, period: ExportBook["periods"][number]): DocTable {
  const columns: Column[] = [NUMBER, NAME];
  const band: Band = [{ label: "", span: 2 }];
  for (const c of period.categories) {
    if (isSingle(c)) {
      columns.push(grade(c.activities[0].name, c.activities[0].published ? undefined : "sin publicar"));
      band.push({ label: formatPercent(c.weight), span: 1 });
      continue;
    }
    for (const a of c.activities) columns.push(grade(a.name, a.published ? undefined : "sin publicar"));
    columns.push(grade("Promedio", undefined));
    band.push({ label: `${c.name} · ${formatPercent(c.weight)}`, span: c.activities.length + 1 });
  }
  columns.push(grade(period.name, formatPercent(period.weight), true));
  band.push({ label: "", span: 1 });
  const rows = book.rows.map((r, i) => {
    const cells: Cell[] = [counter(i), displayName(r.name)];
    for (const c of period.categories) {
      for (const a of c.activities) {
        cells.push(r.exempt?.includes(a.id) ? { v: "no cuenta", tone: "muted" } : gradeCell(r.activities[a.id] ?? null));
      }
      if (!isSingle(c)) cells.push(gradeCell(r.categories[c.id]?.grade ?? null, { incomplete: !r.categories[c.id]?.complete, strong: true }));
    }
    cells.push(gradeCell(r.periods[period.id]?.grade ?? null, { incomplete: !r.periods[period.id]?.complete, strong: true }));
    return cells;
  });
  return {
    name: period.name,
    heading: `${period.name} · ${formatPercent(period.weight)}`,
    newPage: true,
    bands: [band],
    columns,
    rows,
    legend: legendFor(rows),
    fixed: 2,
  };
}

/** The whole Sábana in one sheet: every activity, average, period, current and final grade. */
function fullSheet(book: ExportBook): DocTable {
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const columns: Column[] = [NUMBER, CODE, NAME];
  const top: Band = [{ label: "", span: 3 }];
  const middle: Band = [{ label: "", span: 3 }];
  for (const p of periods) {
    let span = 0;
    for (const c of p.categories) {
      const here = isSingle(c) ? 1 : c.activities.length + 1;
      for (const a of c.activities) columns.push(grade(a.name, a.published ? undefined : "sin publicar"));
      if (!isSingle(c)) columns.push(grade("Promedio"));
      middle.push({ label: isSingle(c) ? formatPercent(c.weight) : `${c.name} · ${formatPercent(c.weight)}`, span: here });
      span += here;
    }
    columns.push(grade(p.name, undefined, true));
    middle.push({ label: "", span: 1 });
    top.push({ label: `${p.name} · ${formatPercent(p.weight)}`, span: span + 1 });
  }
  columns.push(grade("Acumulado"), grade("Puntos", "ganados"), grade("Definitiva", undefined, true), { label: "Pérdida por", sub: "inasistencia", width: 14 });
  top.push({ label: "", span: 4 });
  middle.push({ label: "", span: 4 });
  const rows = book.rows.map((r, i) => {
    const cells: Cell[] = [...who(r, i)];
    for (const p of periods) {
      for (const c of p.categories) {
        for (const a of c.activities) cells.push(r.exempt?.includes(a.id) ? { v: "No cuenta", tone: "muted" } : gradeCell(r.activities[a.id] ?? null));
        if (!isSingle(c)) cells.push(gradeCell(r.categories[c.id]?.grade ?? null, { incomplete: !r.categories[c.id]?.complete }));
      }
      cells.push(gradeCell(r.periods[p.id]?.grade ?? null, { incomplete: !r.periods[p.id]?.complete, strong: true }));
    }
    cells.push(
      gradeCell(r.current.points),
      bonusCell(r),
      gradeCell(r.final.grade, { incomplete: !r.final.complete, strong: true, failing: true }),
      attendanceCell(r),
    );
    return cells;
  });
  return { name: "Sábana", bands: [top, middle], columns, rows, legend: legendFor(rows), fixed: 3 };
}

/** The whole Gradebook. Excel: one sheet with everything, then one per activity. PDF: a summary, then each period. */
export function gradebookDoc(book: ExportBook, section: SectionInfo): ExportDoc {
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const summary = summaryTable(book, "Resumen", true);
  return {
    fileName: `${baseName(section)}-sabana`,
    title: "Sábana de notas",
    section,
    facts: [students(book.rows.length), "Acumulado: solo lo publicado · Definitiva: todo lo calificado"],
    warnings: commonWarnings(book, pendingIn(book)),
    orientation: "landscape",
    pdf: [{ ...summary, heading: "Resumen" }, ...periods.map((p) => periodDetail(book, p))],
    excel: [fullSheet(book), ...periods.flatMap((p) => p.categories.flatMap((c) => c.activities.map((a) => activityTable(book, a, c))))],
    signature: false,
  };
}

/** One student's published grades, as their Notas page shows them (getMyGrades). */
export type StudentGrades = {
  name: string;
  current: { points: string; evaluatedPercent: number };
  attendance: { failed: boolean; unexcused: number; allowed: number; planned: number };
  bonus: { amount: number }[];
  activities: {
    name: string;
    category: string;
    standaloneWeight: number | null;
    period: string;
    feedback: string;
    grade: { state: "pending" } | { state: "exempt" } | { state: "graded"; fixed: string; reason?: "late" | "not-submitted" };
    criteria: { name: string; weight: number; shown: string }[];
  }[];
};

const REASON = { late: "Entrega tarde: vale 0.", "not-submitted": "No entregó: vale 0." } as const;

/** A student's own grades: every published activity with its grade and feedback, then each criterion. */
export function studentDoc(mine: StudentGrades, section: SectionInfo): ExportDoc {
  const who = displayName(mine.name);
  const bonus = mine.bonus.reduce((n, b) => n + b.amount, 0);
  const grades: DocTable = {
    name: "Notas",
    columns: [
      { label: "Corte", width: 10 },
      { label: "Actividad", width: 30 },
      { label: "Parte del plan", width: 22 },
      grade("Nota", undefined, true),
      { label: "Observación", width: 44 },
    ],
    rows: mine.activities.map((a) => {
      const g = a.grade;
      const note = g.state === "graded" && g.reason ? REASON[g.reason] : "";
      return [
        a.period,
        a.name,
        a.standaloneWeight === null ? a.category : `${formatPercent(a.standaloneWeight)} de la nota`,
        g.state === "graded" ? gradeCell(g.fixed, { strong: true }) : { v: g.state === "exempt" ? "No cuenta" : "Pendiente", tone: "muted" },
        [note, a.feedback].filter(Boolean).join(" ") || null,
      ];
    }),
    legend: mine.activities.some((a) => a.grade.state === "exempt") ? ["No cuenta: la actividad no entra en tu promedio del grupo."] : [],
    fixed: 2,
  };
  const criteria: DocTable = {
    name: "Criterios",
    heading: "Detalle por criterio",
    columns: [{ label: "Actividad", width: 30 }, { label: "Criterio", width: 30 }, grade("Peso"), { label: "Valor", align: "right", width: 14 }],
    rows: mine.activities.flatMap((a) => a.criteria.map((c): Cell[] => [a.name, c.name, formatPercent(c.weight), c.shown])),
    fixed: 1,
  };
  return {
    fileName: `${baseName(section)}-notas-${who}`,
    title: `Notas de ${who}`,
    section,
    facts: [
      `Acumulado: ${formatGrade(mine.current.points)} de 5,00 · ${mine.current.evaluatedPercent}\u00a0% evaluado`,
      ...(bonus > 0 ? [`Incluye +${formatBonus(bonus)} en puntos ganados`] : []),
      ...(mine.attendance.planned > 0 ? [`${mine.attendance.unexcused} de ${mine.attendance.allowed} inasistencias permitidas`] : []),
      "Solo notas publicadas",
    ],
    warnings: mine.attendance.failed ? ["Pérdida por inasistencia: superó el 20\u00a0% de las sesiones."] : [],
    orientation: "portrait",
    pdf: criteria.rows.length > 0 ? [grades, criteria] : [grades],
    excel: criteria.rows.length > 0 ? [grades, criteria] : [grades],
    signature: false,
  };
}
