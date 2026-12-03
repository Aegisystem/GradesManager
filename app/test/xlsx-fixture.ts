import { strToU8, zipSync } from "fflate";

/** Builds a tiny .xlsx in memory: one sheet, cells given as {"F19": "text"}. For tests only. */
export function buildXlsx(cells: Record<string, string>, { sharedStrings = false } = {}): Uint8Array {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const byRow = new Map<number, [string, string][]>();
  for (const [ref, text] of Object.entries(cells)) {
    const row = Number(/\d+$/.exec(ref)![0]);
    byRow.set(row, [...(byRow.get(row) ?? []), [ref, text]]);
  }
  const shared: string[] = [];
  const rowsXml = [...byRow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([row, refs]) => {
      const cellsXml = refs
        .map(([ref, text]) => {
          if (!sharedStrings) return `<c r="${ref}" t="inlineStr"><is><t>${escape(text)}</t></is></c>`;
          shared.push(text);
          return `<c r="${ref}" t="s"><v>${shared.length - 1}</v></c>`;
        })
        .join("");
      return `<row r="${row}">${cellsXml}</row>`;
    })
    .join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0"?><workbook/>'),
    "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0"?><worksheet><sheetData>${rowsXml}</sheetData></worksheet>`),
  };
  if (sharedStrings) {
    files["xl/sharedStrings.xml"] = strToU8(
      `<?xml version="1.0"?><sst>${shared.map((s) => `<si><t>${escape(s)}</t></si>`).join("")}</sst>`,
    );
  }
  return zipSync(files);
}

/** An invented MATR43 block with the real report's layout, starting at `top`. */
export function matr43Block(
  top: number,
  block: { term: string; subject: [string, string]; section: string; teacher: string; students: [string, string, string, string, string][] },
): Record<string, string> {
  const r = (n: number) => top + n;
  const cells: Record<string, string> = {
    [`K${r(0)}`]: "UNIVERSIDAD DE PRUEBA",
    [`K${r(1)}`]: "LISTA DE CLASES - DIRECTORIO ALUMNOS",
    [`V${r(1)}`]: "0000000000",
    [`V${r(2)}`]: "MATR43_GWT",
    [`K${r(3)}`]: `Sede: Sede Principal, periodo: ${block.term}, programa: INGENIERIA DE SISTEMAS`,
    [`C${r(8)}`]: "Facultad:",
    [`H${r(8)}`]: "FACULTAD DE PRUEBA",
    [`C${r(9)}`]: "Programa:",
    [`H${r(9)}`]: "22",
    [`C${r(10)}`]: "Materia:",
    [`H${r(10)}`]: block.subject[0],
    [`I${r(10)}`]: block.subject[1],
    [`R${r(10)}`]: "Pensum:",
    [`C${r(11)}`]: "Grupo:",
    [`H${r(11)}`]: block.section,
    [`R${r(11)}`]: "Nivel:",
    [`C${r(12)}`]: "Docente:",
    [`H${r(13)}`]: block.teacher,
    [`D${r(16)}`]: "(*) Estudiantes sin pago  (X) Estudiantes sin formalización de matrícula ",
    [`B${r(17)}`]: "No.",
    [`E${r(17)}`]: "Código",
    [`J${r(17)}`]: "No. Identificación",
    [`M${r(17)}`]: "Código programa",
    [`N${r(17)}`]: "Nombre",
    [`O${r(17)}`]: "Correo Institucional",
    [`Q${r(17)}`]: "Móvil",
    [`T${r(17)}`]: "Observaciones",
  };
  block.students.forEach(([code, id, name, email, phone], i) => {
    const row = r(18 + i);
    Object.assign(cells, {
      [`B${row}`]: String(i + 1),
      [`F${row}`]: code,
      [`J${row}`]: id,
      [`M${row}`]: "22",
      [`N${row}`]: name,
      [`O${row}`]: email,
      [`Q${row}`]: phone,
    });
  });
  return cells;
}
