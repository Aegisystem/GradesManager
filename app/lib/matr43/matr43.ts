import type { RosterEntry } from "../roster-import";
import type { Row } from "./xlsx";

export type { RosterEntry };

/**
 * The university's MATR43 class list ("Lista de clases – directorio alumnos").
 * Only code, name and institutional email are kept; the ID number and phone
 * columns are never read into the result. A table whose ID column cannot be
 * recognized is not read at all, so an ID number can never pass for a code.
 */
export type Matr43Block = {
  termCode: string | null;
  subjectCode: string;
  subjectName: string;
  sectionNumber: string;
  teacherName: string | null;
  students: RosterEntry[];
  /** Rows that looked like students but lacked a usable code, name or email. */
  skipped: number;
};

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const isLabel = (text: string) => text.trim().endsWith(":");

/** Values after a label on its row, up to the next label ("Pensum:", "Nivel:"…). */
function after(row: Row, label: string): string[] {
  const index = row.cells.findIndex((c) => normalize(c.text) === label);
  if (index === -1) return [];
  const values: string[] = [];
  for (const cell of row.cells.slice(index + 1)) {
    if (isLabel(cell.text)) break;
    values.push(cell.text);
  }
  return values;
}

type Columns = { number: number; code: number; id: number; name: number; email: number; phone: number };

function headerColumns(row: Row): Columns | null {
  const find = (test: (label: string) => boolean) => row.cells.find((c) => test(normalize(c.text)))?.col;
  const code = find((l) => l === "codigo");
  const id = find((l) => l.includes("identificacion"));
  const name = find((l) => l === "nombre");
  const email = find((l) => l.startsWith("correo"));
  // Without a recognized ID column the code range cannot be bounded: read nothing.
  if (code === undefined || id === undefined || name === undefined || email === undefined) return null;
  if (!(code < id && id < name && name < email)) return null;
  return {
    number: find((l) => l === "no." || l === "no") ?? 0,
    code,
    id,
    name,
    email,
    phone: find((l) => l === "movil" || l === "celular" || l === "telefono") ?? Number.MAX_SAFE_INTEGER,
  };
}

/** A roster row carries its order number under "No." or an email; title rows of the next block do not. */
const looksLikeStudentRow = (row: Row, cols: Columns) =>
  row.cells.some((c) => (c.col === cols.number && /^\d+$/.test(c.text)) || (c.col >= cols.email && c.text.includes("@")));

function studentFrom(row: Row, cols: Columns): RosterEntry | null {
  // Values can sit right of their header because header cells are merged.
  // The report marks some codes with (*) or (X); strip those marks.
  const code = row.cells
    .filter((c) => c.col >= cols.code && c.col < cols.id)
    .map((c) => c.text.replace(/^[\s*xX()]+/, "").trim())
    .find((t) => /^\d{5,}$/.test(t));
  const name = row.cells.find((c) => c.col >= cols.name && c.col < cols.email)?.text;
  const email = row.cells.find((c) => c.col >= cols.email && c.col < cols.phone && c.text.includes("@"))?.text;
  if (!code || !name || !email) return null;
  return { code, name: name.replace(/\s+/g, " ").trim(), email: email.trim().toLowerCase() };
}

/** A row holding just a person's name: one cell, not a label, not a legend. */
const isLoneName = (row: Row) =>
  row.cells.length === 1 && !isLabel(row.cells[0].text) && !row.cells[0].text.trim().startsWith("(");

/** Every section block found in a MATR43 workbook, in file order; repeated sections are merged. */
export function parseMatr43(sheets: Row[][]): Matr43Block[] {
  const blocks: Matr43Block[] = [];
  for (const rows of sheets) {
    let termCode: string | null = null;
    let current: Matr43Block | null = null;
    let columns: Columns | null = null;
    let awaitingTeacher = false;

    for (const row of rows) {
      const term = /periodo:\s*(\d{4}[a-z])\b/.exec(normalize(row.cells.map((c) => c.text).join(" ")));
      if (term) termCode = term[1].toUpperCase();

      const subject = after(row, "materia:");
      if (subject.length > 0) {
        current = {
          termCode,
          subjectCode: subject[0],
          subjectName: subject.slice(1).join(" "),
          sectionNumber: "",
          teacherName: null,
          students: [],
          skipped: 0,
        };
        blocks.push(current);
        columns = null;
        awaitingTeacher = false;
        continue;
      }
      if (!current) continue;

      const section = after(row, "grupo:");
      if (section.length > 0) {
        current.sectionNumber = section[0];
        continue;
      }
      if (row.cells.some((c) => normalize(c.text) === "docente:")) {
        const teacher = after(row, "docente:");
        if (teacher.length > 0) current.teacherName = teacher[0];
        else awaitingTeacher = true;
        continue;
      }
      if (awaitingTeacher) {
        awaitingTeacher = false;
        if (isLoneName(row)) {
          current.teacherName = row.cells[0].text;
          continue;
        }
      }

      const header = headerColumns(row);
      if (header) {
        columns = header;
        continue;
      }
      if (columns && looksLikeStudentRow(row, columns)) {
        const student = studentFrom(row, columns);
        if (student) current.students.push(student);
        else current.skipped += 1;
      }
    }
  }
  return mergeRepeated(blocks.filter((b) => b.sectionNumber !== ""));
}

/** The report can repeat a section on a new page: join its students, keeping first-seen order. */
function mergeRepeated(blocks: Matr43Block[]): Matr43Block[] {
  const byKey = new Map<string, Matr43Block>();
  for (const block of blocks) {
    const key = `${block.termCode}|${block.subjectCode}|${block.sectionNumber}`;
    const seen = byKey.get(key);
    if (!seen) {
      byKey.set(key, block);
      continue;
    }
    const codes = new Set(seen.students.map((s) => s.code));
    for (const s of block.students) if (!codes.has(s.code)) seen.students.push(s);
    seen.skipped += block.skipped;
    seen.teacherName ??= block.teacherName;
  }
  return [...byKey.values()];
}
