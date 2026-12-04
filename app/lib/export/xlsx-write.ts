import { strToU8, zipSync } from "fflate";

import { displayName } from "~/lib/display-name";
import type { Cell, DocTable, ExportDoc, RichCell } from "./document";

/**
 * A small .xlsx writer for exports built in the browser, styled like the
 * app's Acta look: a serif title and the section's code line above the
 * table, navy header row, hairline rules, the key column bold on a grey
 * wash, frozen headers and student columns, and a page setup that prints
 * on one page wide. Text and numbers only: no formulas, no dates.
 */

// XML 1.0 forbids control characters (other than tab, newline, return) and lone surrogates: Excel calls such a file corrupt.
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const escapeXml = (s: string) =>
  s.replace(FORBIDDEN, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function columnName(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}
const ref = (row: number, col: number) => `${columnName(col)}${row}`;

/** Sheet names: at most 31 characters, none of : \\ / ? * [ ], unique. */
export function sheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const clean = [...raw.replace(FORBIDDEN, "").replace(/[:\\/?*[\]]/g, " ").trim().replace(/^'+|'+$/g, "")];
    const cut = (n: number) => clean.slice(0, n).join("").trim();
    const base = cut(31) || "Hoja";
    let name = base.toLowerCase() === "history" ? "Historial" : base;
    // Keep the suffix inside Excel's 31 characters, cutting whole characters (never half a surrogate pair).
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${cut(31 - ` (${i})`.length) || "Hoja"} (${i})`;
    used.add(name.toLowerCase());
    return name;
  });
}

// ---- Styles: fonts, fills and borders, combined into cell formats on demand ----

const NAVY = "FF1F3C6E";
const INK = "FF1B1F24";
const MUTED = "FF59616D";
const ALERT = "FFB42318";
const RULE = "FFDFE2E6";
const WASH = "FFEAF0F8";
const SUBTLE = "FFF5F6F8";

type Font = { size: number; color: string; bold?: boolean; italic?: boolean; serif?: boolean };
type Xf = {
  font: Font;
  fill?: string;
  border?: "bottom" | "box";
  numFmt?: number;
  align?: "left" | "right" | "center";
  wrap?: boolean;
  top?: boolean;
};

const NUM_FORMATS: Record<number, string> = { 164: "0.00", 165: "+0.0##", 166: "0" };

class Styles {
  private fonts: string[] = ['<font><sz val="10"/><color rgb="FF1B1F24"/><name val="Calibri"/></font>'];
  private fills: string[] = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private borders: string[] = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  private xfs: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private index = new Map<string, number>();

  private add(list: string[], xml: string): number {
    const at = list.indexOf(xml);
    if (at >= 0) return at;
    list.push(xml);
    return list.length - 1;
  }

  of(x: Xf): number {
    const key = JSON.stringify(x);
    const known = this.index.get(key);
    if (known !== undefined) return known;
    const f = x.font;
    const font = this.add(
      this.fonts,
      `<font>${f.bold ? "<b/>" : ""}${f.italic ? "<i/>" : ""}<sz val="${f.size}"/><color rgb="${f.color}"/><name val="${f.serif ? "Georgia" : "Calibri"}"/></font>`,
    );
    const fill = x.fill ? this.add(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="${x.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const line = `<color rgb="${RULE}"/>`;
    const border =
      x.border === "box"
        ? this.add(this.borders, `<border><left style="thin">${line}</left><right style="thin">${line}</right><top style="thin">${line}</top><bottom style="thin">${line}</bottom><diagonal/></border>`)
        : x.border === "bottom"
          ? this.add(this.borders, `<border><left/><right/><top/><bottom style="thin">${line}</bottom><diagonal/></border>`)
          : 0;
    const numFmt = x.numFmt ?? 0;
    const alignment =
      x.align || x.wrap || x.top
        ? `<alignment${x.align ? ` horizontal="${x.align}"` : ""} vertical="${x.top ? "top" : "center"}"${x.wrap ? ' wrapText="1"' : ""}/>`
        : "";
    const xml = `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${numFmt ? ' applyNumberFormat="1"' : ""}${font ? ' applyFont="1"' : ""}${fill ? ' applyFill="1"' : ""}${border ? ' applyBorder="1"' : ""}${alignment ? ' applyAlignment="1"' : ""}>${alignment}</xf>`;
    this.xfs.push(xml);
    const id = this.xfs.length - 1;
    this.index.set(key, id);
    return id;
  }

  xml(): string {
    const fmts = Object.entries(NUM_FORMATS)
      .map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${escapeXml(code)}"/>`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${Object.keys(NUM_FORMATS).length}">${fmts}</numFmts><fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts><fills count="${this.fills.length}">${this.fills.join("")}</fills><borders count="${this.borders.length}">${this.borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

// ---- Sheets ----

type Written = { xml: string; printRows: [number, number] };

const rich = (c: Cell): RichCell => (c !== null && typeof c === "object" ? c : { v: c });

function sheetXml(doc: ExportDoc, table: DocTable, styles: Styles): Written {
  const cols = table.columns.length;
  const rows: string[] = [];
  const merges: string[] = [];
  let r = 0;

  const put = (row: number, col: number, value: string | number | null, style: number) => {
    if (value === null || value === "") return `<c r="${ref(row, col)}" s="${style}"/>`;
    if (typeof value === "number") return `<c r="${ref(row, col)}" s="${style}"><v>${value}</v></c>`;
    return `<c r="${ref(row, col)}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  };
  const line = (cells: string[], height?: number) => {
    r += 1;
    rows.push(`<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells.join("")}</row>`);
  };
  const banner = (text: string, font: Font, height?: number) => {
    line([put(r + 1, 1, text, styles.of({ font }))], height);
    if (cols > 1) merges.push(`${ref(r, 1)}:${ref(r, cols)}`);
  };

  const s = doc.section;
  banner(doc.title, { size: 16, color: NAVY, bold: true, serif: true }, 26);
  banner(`${s.subjectCode} · GRUPO ${s.sectionNumber} · ${s.termCode} · ${displayName(s.subjectName)}`, { size: 9, color: NAVY, bold: true });
  const facts = [...(s.teacherName ? [`Docente: ${displayName(s.teacherName)}`] : []), ...doc.facts].join(" · ");
  banner(facts, { size: 10, color: MUTED });
  for (const w of doc.warnings) banner(w, { size: 10, color: ALERT, bold: true });
  line([]);

  const headerStart = r + 1;
  for (const band of table.bands ?? []) {
    const style = styles.of({ font: { size: 10, color: NAVY, bold: true }, fill: WASH, border: "box", align: "center" });
    const cells: string[] = [];
    let col = 1;
    const next = r + 1;
    for (const part of band) {
      for (let k = 0; k < part.span; k++) cells.push(put(next, col + k, k === 0 ? part.label : null, style));
      if (part.span > 1) merges.push(`${ref(next, col)}:${ref(next, col + part.span - 1)}`);
      col += part.span;
    }
    line(cells, 18);
  }
  const hasSub = table.columns.some((c) => c.sub);
  line(
    table.columns.map((c, i) =>
      put(
        r + 1,
        i + 1,
        c.sub ? `${c.label}\n${c.sub}` : c.label,
        styles.of({ font: { size: 10, color: "FFFFFFFF", bold: true }, fill: NAVY, border: "box", align: c.align ?? "left", wrap: true }),
      ),
    ),
    hasSub ? 30 : 20,
  );
  const headerEnd = r;

  for (const row of table.rows) {
    const next = r + 1;
    line(
      row.map((cell, i) => {
        const c = rich(cell);
        const column = table.columns[i];
        const strong = c.strong || column?.strong;
        const color = c.tone === "alert" ? ALERT : c.tone === "muted" ? MUTED : INK;
        const numFmt = typeof c.v === "number" ? (c.format === "int" ? 166 : c.format === "bonus" ? 165 : 164) : 49;
        const style = styles.of({
          font: { size: 10, color, bold: strong, italic: c.incomplete },
          fill: column?.strong ? SUBTLE : undefined,
          border: "bottom",
          numFmt,
          align: column?.align ?? "left",
          // Long text (feedback) wraps inside its column.
          wrap: typeof c.v === "string" && c.v.length > (column?.width ?? 10),
          top: true,
        });
        return put(next, i + 1, c.v, style);
      }),
    );
  }

  if (table.legend?.length) {
    line([]);
    for (const text of table.legend) banner(text, { size: 9, color: MUTED, italic: true });
  }

  const widths = table.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("");
  const fixedCols = Math.min(table.fixed, cols);
  const pane = `<pane${fixedCols ? ` xSplit="${fixedCols}"` : ""} ySplit="${headerEnd}" topLeftCell="${ref(headerEnd + 1, fixedCols + 1)}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${ref(headerEnd + 1, fixedCols + 1)}" sqref="${ref(headerEnd + 1, fixedCols + 1)}"/>`;
  const footer = escapeXml(`&L&8GradesManager · ${s.subjectCode} Gr ${s.sectionNumber} · ${s.termCode}&R&8Página &P de &N`);
  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${widths}</cols>` +
    `<sheetData>${rows.join("")}</sheetData>` +
    (merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "") +
    `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
    `<pageSetup paperSize="9" orientation="${doc.orientation}" fitToWidth="1" fitToHeight="0"/>` +
    `<headerFooter><oddFooter>${footer}</oddFooter></headerFooter>` +
    `</worksheet>`;
  return { xml, printRows: [headerStart, headerEnd] };
}

export function writeWorkbook(doc: ExportDoc): Uint8Array {
  const tables = doc.excel;
  const names = sheetNames(tables.map((t) => t.name));
  const styles = new Styles();
  const sheets = tables.map((t) => sheetXml(doc, t, styles));
  const quote = (n: string) => `'${n.replace(/'/g, "''")}'`;
  // The header rows repeat at the top of every printed page.
  const printTitles = sheets
    .map((w, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escapeXml(quote(names[i]))}!$${w.printRows[0]}:$${w.printRows[1]}</definedName>`)
    .join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
        .map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets><definedNames>${printTitles}</definedNames></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
  };
  sheets.forEach((w, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(w.xml)));
  // Styles last: every sheet has registered its cell formats by now.
  files["xl/styles.xml"] = strToU8(styles.xml());
  return zipSync(files);
}
