import type { RosterEntry } from "../roster-import";
import type { Row } from "./xlsx";

export type { RosterEntry };

/**
 * The university's MATR43 class list ("Lista de clases – directorio alumnos").
 * Only code, name and institutional email are kept; the ID number and phone
 * columns are skipped while scanning and never leave this function.
 */
export type Matr43Block = {
  termCode: string | null;
  subjectCode: string;
  subjectName: string;
  sectionNumber: string;
  teacherName: string | null;
  students: RosterEntry[];
};

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Values after a label on its row, up to the next label ("Pensum:", "Nivel:"…). */
function after(row: Row, label: string): string[] {
  const index = row.cells.findIndex((c) => normalize(c.text) === label);
  if (index === -1) return [];
  const values: string[] = [];
  for (const cell of row.cells.slice(index + 1)) {
    if (cell.text.trim().endsWith(":")) break;
    values.push(cell.text);
  }
  return values;
}

type Columns = { code: number; id: number; name: number; email: number; phone: number };

function headerColumns(row: Row): Columns | null {
  const find = (label: string) => row.cells.find((c) => normalize(c.text) === label)?.col;
  const code = find("codigo");
  const id = find("no. identificacion");
  const name = find("nombre");
  const email = find("correo institucional");
  if (code === undefined || name === undefined || email === undefined) return null;
  return { code, id: id ?? name, name, email, phone: find("movil") ?? Number.MAX_SAFE_INTEGER };
}

function studentFrom(row: Row, cols: Columns): RosterEntry | null {
  // Values can sit right of their header because header cells are merged.
  const code = row.cells.find((c) => c.col >= cols.code && c.col < cols.id && /^\d{5,}$/.test(c.text))?.text;
  const name = row.cells.find((c) => c.col >= cols.name && c.col < cols.email)?.text;
  const email = row.cells.find((c) => c.col >= cols.email && c.col < cols.phone && c.text.includes("@"))?.text;
  if (!code || !name || !email) return null;
  return { code, name: name.replace(/\s+/g, " ").trim(), email: email.trim().toLowerCase() };
}

/** Every section block found in a MATR43 workbook, in file order. */
export function parseMatr43(sheets: Row[][]): Matr43Block[] {
  const blocks: Matr43Block[] = [];
  for (const rows of sheets) {
    let termCode: string | null = null;
    let current: Matr43Block | null = null;
    let columns: Columns | null = null;
    let awaitingTeacher = false;

    for (const row of rows) {
      const joined = row.cells.map((c) => c.text).join(" ");
      const term = /periodo:\s*(\d{4}[A-Z])\b/i.exec(joined);
      if (term) termCode = term[1].toUpperCase();

      const subject = after(row, "materia:");
      if (subject.length > 0) {
        current = { termCode, subjectCode: subject[0], subjectName: subject.slice(1).join(" "), sectionNumber: "", teacherName: null, students: [] };
        blocks.push(current);
        columns = null;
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
        current.teacherName = row.cells[0]?.text ?? null;
        awaitingTeacher = false;
        continue;
      }

      const header = headerColumns(row);
      if (header) {
        columns = header;
        continue;
      }
      if (columns) {
        const student = studentFrom(row, columns);
        if (student) current.students.push(student);
      }
    }
  }
  return blocks.filter((b) => b.sectionNumber !== "");
}
