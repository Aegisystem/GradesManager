/**
 * What the browser sends after reading a MATR43: section blocks with code,
 * name and email per student. The server trusts none of it: this rebuilds
 * every block from known fields only, so extra fields (an ID number from a
 * modified client) are dropped.
 */
import { isPlausibleEmail, normalizeEmail } from "./email";

export type RosterEntry = { code: string; name: string; email: string };
export type ImportBlock = {
  termCode: string;
  subjectCode: string;
  subjectName: string;
  sectionNumber: string;
  teacherName: string | null;
  students: RosterEntry[];
};

export const MAX_BLOCKS = 20;
export const MAX_STUDENTS = 300;

type Parsed = { ok: true; blocks: ImportBlock[] } | { ok: false; error: string };

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > 0 && clean.length <= max ? clean : null;
}

function matching(value: unknown, pattern: RegExp): string | null {
  const clean = text(value, 40)?.toUpperCase() ?? null;
  return clean !== null && pattern.test(clean) ? clean : null;
}

function student(raw: unknown): RosterEntry | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const code = matching(r.code, /^\d{5,12}$/);
  const name = text(r.name, 120);
  const email = typeof r.email === "string" ? normalizeEmail(r.email) : "";
  if (!code || !name || email.length > 254 || !isPlausibleEmail(email)) return null;
  return { code, name, email };
}

function block(raw: unknown): ImportBlock | string {
  if (typeof raw !== "object" || raw === null) return "Un grupo llegó vacío.";
  const r = raw as Record<string, unknown>;
  const termCode = matching(r.termCode, /^\d{4}[AB]$/);
  const subjectCode = matching(r.subjectCode, /^[A-Z0-9]{2,12}$/);
  const subjectName = text(r.subjectName, 120);
  const sectionNumber = matching(r.sectionNumber, /^[A-Z0-9]{1,4}$/);
  const teacherName = r.teacherName == null ? null : text(r.teacherName, 120);
  if (!termCode || !subjectCode || !subjectName || !sectionNumber) return "Un grupo no tiene materia, número o periodo válidos.";
  if (!Array.isArray(r.students) || r.students.length === 0) return `El grupo ${subjectCode} ${sectionNumber} no tiene estudiantes.`;
  if (r.students.length > MAX_STUDENTS) return `El grupo ${subjectCode} ${sectionNumber} tiene más de ${MAX_STUDENTS} estudiantes.`;
  const students: RosterEntry[] = [];
  const codes = new Set<string>();
  const emails = new Set<string>();
  for (const s of r.students) {
    const parsed = student(s);
    if (!parsed) return `El grupo ${subjectCode} ${sectionNumber} tiene un estudiante sin código, nombre o correo válidos.`;
    if (codes.has(parsed.code)) return `El grupo ${subjectCode} ${sectionNumber} repite el código ${parsed.code}.`;
    // Students sign in by email: two students with one email would see each other's grades.
    if (emails.has(parsed.email)) return `El grupo ${subjectCode} ${sectionNumber} repite el correo ${parsed.email}.`;
    codes.add(parsed.code);
    emails.add(parsed.email);
    students.push(parsed);
  }
  return { termCode, subjectCode, subjectName, sectionNumber, teacherName, students };
}

export function parseImportRequest(input: unknown): Parsed {
  const blocksRaw = typeof input === "object" && input !== null ? (input as { blocks?: unknown }).blocks : undefined;
  if (!Array.isArray(blocksRaw) || blocksRaw.length === 0) return { ok: false, error: "No llegó ningún grupo." };
  if (blocksRaw.length > MAX_BLOCKS) return { ok: false, error: `Carga como máximo ${MAX_BLOCKS} grupos a la vez.` };
  const blocks: ImportBlock[] = [];
  for (const raw of blocksRaw) {
    const parsed = block(raw);
    if (typeof parsed === "string") return { ok: false, error: parsed };
    blocks.push(parsed);
  }
  return { ok: true, blocks };
}

/** A re-uploaded roster for one existing section: just its students, checked like a block's. */
export function parseRosterUpdate(input: unknown): { ok: true; students: RosterEntry[] } | { ok: false; error: string } {
  const raw = typeof input === "object" && input !== null ? (input as { students?: unknown }).students : undefined;
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: "La lista llegó sin estudiantes." };
  if (raw.length > MAX_STUDENTS) return { ok: false, error: `La lista tiene más de ${MAX_STUDENTS} estudiantes.` };
  const students: RosterEntry[] = [];
  const codes = new Set<string>();
  const emails = new Set<string>();
  for (const s of raw) {
    const parsed = student(s);
    if (!parsed) return { ok: false, error: "Un estudiante no tiene código, nombre o correo válidos." };
    if (codes.has(parsed.code)) return { ok: false, error: `La lista repite el código ${parsed.code}.` };
    if (emails.has(parsed.email)) return { ok: false, error: `La lista repite el correo ${parsed.email}.` };
    codes.add(parsed.code);
    emails.add(parsed.email);
    students.push(parsed);
  }
  return { ok: true, students };
}
