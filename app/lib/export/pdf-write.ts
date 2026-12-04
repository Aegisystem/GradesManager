import type { jsPDF as JsPdf } from "jspdf";
import type { CellDef, RowInput } from "jspdf-autotable";

import { displayName } from "~/lib/display-name";
import type { Cell, DocTable, ExportDoc, RichCell } from "./document";

/**
 * The export documents as PDF files, built in the browser with jsPDF and
 * drawn in the app's Acta look: a navy masthead with the mark on the first
 * page, the section's code line and a serif title, a table with a navy
 * header row and hairline rules, the key column bold on a grey wash, a
 * signature line when the document is something a teacher reports, and
 * page numbers. The fonts are the app's own (Source Serif 4 and Archivo),
 * embedded from /fonts/pdf. The library loads only when someone asks for a PDF.
 */

const NAVY: [number, number, number] = [31, 60, 110];
const INK: [number, number, number] = [27, 31, 36];
const MUTED: [number, number, number] = [89, 97, 109];
const ALERT: [number, number, number] = [180, 35, 24];
const RULE: [number, number, number] = [223, 226, 230];
const WASH: [number, number, number] = [234, 240, 248];
const SUBTLE: [number, number, number] = [245, 246, 248];
const WHITE: [number, number, number] = [255, 255, 255];

const MARGIN = 14;
const MASTHEAD = 18;

const FONTS = [
  ["Archivo-Regular.ttf", "Archivo", "normal"],
  ["Archivo-SemiBold.ttf", "Archivo", "bold"],
  ["SourceSerif4-SemiBold.ttf", "SourceSerif", "bold"],
] as const;

export type FontLoader = (file: string) => Promise<ArrayBuffer>;
const fromSite: FontLoader = (file) =>
  fetch(`/fonts/pdf/${file}`).then((r) => {
    if (!r.ok) throw new Error(`No se pudo cargar la fuente ${file}`);
    return r.arrayBuffer();
  });

function base64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const rich = (c: Cell): RichCell => (c !== null && typeof c === "object" ? c : { v: c });

/** A value as the PDF shows it: grades with 2 decimals and a decimal comma, a dash for no grade. */
export function cellText(c: RichCell): string {
  if (c.v === null) return "—";
  if (typeof c.v === "string") return c.v;
  if (c.format === "int") return String(c.v);
  if (c.format === "bonus") return `+${c.v.toFixed(3).replace(/\.?0+$/, "").replace(".", ",")}`;
  return `${c.v.toFixed(2).replace(".", ",")}${c.incomplete ? "*" : ""}`;
}

/** The Acta mark: a sheet with a folded corner and ruled lines, drawn in a 22-unit box. */
function mark(pdf: JsPdf, x: number, y: number, size: number) {
  const u = size / 22;
  const at = (px: number, py: number): [number, number] => [x + px * u, y + py * u];
  pdf.setDrawColor(...WHITE);
  pdf.setLineWidth(1.6 * u);
  pdf.setLineJoin("round");
  pdf.setLineCap("round");
  const sheet: [number, number][] = [at(4, 2.8), at(14, 2.8), at(18, 6.8), at(18, 19.2), at(4, 19.2), at(4, 2.8)];
  for (let i = 1; i < sheet.length; i++) pdf.line(...sheet[i - 1], ...sheet[i]);
  pdf.line(...at(14, 2.8), ...at(14, 6.8));
  pdf.line(...at(14, 6.8), ...at(18, 6.8));
  pdf.line(...at(7.5, 10.5), ...at(14.5, 10.5));
  pdf.line(...at(7.5, 13.5), ...at(14.5, 13.5));
  pdf.line(...at(7.5, 16.5), ...at(11.5, 16.5));
}

function masthead(pdf: JsPdf, generatedAt: string) {
  const width = pdf.internal.pageSize.getWidth();
  pdf.setFillColor(...NAVY);
  pdf.rect(0, 0, width, MASTHEAD, "F");
  mark(pdf, MARGIN, 5.5, 7);
  pdf.setFont("Archivo", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(...WHITE);
  pdf.text("GradesManager", MARGIN + 9.5, 10.6);
  pdf.setFont("Archivo", "normal");
  pdf.setFontSize(8);
  pdf.text(`Generado el ${generatedAt}`, width - MARGIN, 10.6, { align: "right" });
}

/** The document's head on the first page; returns where the content starts. */
function head(pdf: JsPdf, doc: ExportDoc, generatedAt: string): number {
  masthead(pdf, generatedAt);
  const width = pdf.internal.pageSize.getWidth() - 2 * MARGIN;
  const s = doc.section;
  let y = MASTHEAD + 10;
  pdf.setFont("Archivo", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...NAVY);
  pdf.setCharSpace(0.35);
  pdf.text(`${s.subjectCode} · GRUPO ${s.sectionNumber} · ${s.termCode} · ${s.subjectName.toUpperCase()}`, MARGIN, y);
  pdf.setCharSpace(0);
  y += 9;
  pdf.setFont("SourceSerif", "bold");
  pdf.setFontSize(21);
  pdf.setTextColor(...INK);
  const title = pdf.splitTextToSize(doc.title, width) as string[];
  pdf.text(title, MARGIN, y);
  y += 7.5 * title.length;
  pdf.setFont("Archivo", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(...MUTED);
  const facts = [...(s.teacherName ? [`Docente: ${displayName(s.teacherName)}`] : []), ...doc.facts].join("  ·  ");
  const factLines = pdf.splitTextToSize(facts, width) as string[];
  pdf.text(factLines, MARGIN, y);
  y += 4.4 * factLines.length;
  if (doc.warnings.length > 0) {
    y += 1.5;
    pdf.setFont("Archivo", "bold");
    pdf.setTextColor(...ALERT);
    for (const w of doc.warnings) {
      const lines = pdf.splitTextToSize(w, width) as string[];
      pdf.text(lines, MARGIN, y);
      y += 4.4 * lines.length;
    }
  }
  return y + 3;
}

/** Later pages: a hairline and the document's name, so a loose page still says what it is. Once per page. */
const headed = new WeakMap<JsPdf, Set<number>>();
function runningHead(pdf: JsPdf, doc: ExportDoc) {
  const page = pdf.getCurrentPageInfo().pageNumber;
  const done = headed.get(pdf) ?? new Set<number>();
  headed.set(pdf, done);
  if (page === 1 || done.has(page)) return;
  done.add(page);
  const width = pdf.internal.pageSize.getWidth();
  pdf.setDrawColor(...NAVY);
  pdf.setLineWidth(0.6);
  pdf.line(MARGIN, 9, width - MARGIN, 9);
  pdf.setFont("Archivo", "normal");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...MUTED);
  pdf.text(`${doc.title} · ${doc.section.subjectCode} Gr ${doc.section.sectionNumber} · ${doc.section.termCode}`, MARGIN, 7);
}

function footer(pdf: JsPdf, doc: ExportDoc, page: number, total: string) {
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  pdf.setFont("Archivo", "normal");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...MUTED);
  pdf.text(`GradesManager · ${doc.section.subjectCode} Gr ${doc.section.sectionNumber} · ${doc.section.termCode}`, MARGIN, height - 8);
  pdf.text(`Página ${page} de ${total}`, width - MARGIN, height - 8, { align: "right" });
}

async function drawTable(pdf: JsPdf, doc: ExportDoc, table: DocTable, startY: number): Promise<number> {
  const { autoTable } = await import("jspdf-autotable");
  const pageWidth = pdf.internal.pageSize.getWidth() - 2 * MARGIN;
  const units = table.columns.reduce((n, c) => n + c.width, 0);
  // Wide tables keep a readable column width and continue on the next page, repeating who each row is.
  const perUnit = Math.max(pageWidth / units, 0.95);
  const split = pageWidth / units < 0.95;
  const many = table.columns.length > 12;
  const fontSize = many ? 7 : 8.5;

  const headRows: RowInput[] = [
    ...(table.bands ?? []).map((band) =>
      band.map(
        (part): CellDef => ({
          content: part.label,
          colSpan: part.span,
          styles: { fillColor: part.label ? WASH : WHITE, textColor: NAVY, halign: "center", fontSize: fontSize - 0.5 },
        }),
      ),
    ),
    table.columns.map(
      (c): CellDef => ({
        content: c.sub ? `${c.label}\n${c.sub}` : c.label,
        styles: { halign: c.align ?? "left" },
      }),
    ),
  ];
  const body: RowInput[] = table.rows.map((row) =>
    row.map((cell, i): CellDef => {
      const c = rich(cell);
      const column = table.columns[i];
      const strong = c.strong || column?.strong;
      return {
        content: cell === null ? "" : cellText(c),
        styles: {
          fontStyle: strong ? "bold" : "normal",
          textColor: c.tone === "alert" ? ALERT : c.tone === "muted" || c.v === null ? MUTED : INK,
          ...(column?.strong ? { fillColor: SUBTLE } : {}),
        },
      };
    }),
  );

  autoTable(pdf, {
    head: headRows,
    body,
    startY,
    margin: { top: 14, bottom: 16, left: MARGIN, right: MARGIN },
    theme: "plain",
    showHead: "everyPage",
    rowPageBreak: "avoid",
    styles: {
      font: "Archivo",
      fontSize,
      textColor: INK,
      cellPadding: { top: 1.5, bottom: 1.5, left: 1.6, right: 1.6 },
      lineColor: RULE,
      lineWidth: { bottom: 0.15, top: 0, left: 0, right: 0 },
      valign: "top",
      overflow: "linebreak",
    },
    headStyles: { font: "Archivo", fontStyle: "bold", fillColor: NAVY, textColor: WHITE, valign: "bottom", fontSize: fontSize - 0.5, lineWidth: 0 },
    columnStyles: Object.fromEntries(table.columns.map((c, i) => [i, { cellWidth: c.width * perUnit, halign: c.align ?? "left" }])),
    ...(split ? { horizontalPageBreak: true, horizontalPageBreakRepeat: Array.from({ length: table.fixed }, (_, i) => i) } : {}),
    willDrawPage: () => runningHead(pdf, doc),
  });
  // jsPDF-AutoTable records where the table ended on the document.
  let y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  if (table.legend?.length) {
    pdf.setFont("Archivo", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(...MUTED);
    for (const line of table.legend) {
      pdf.text(line, MARGIN, y);
      y += 3.8;
    }
  }
  return y;
}

function signature(pdf: JsPdf, doc: ExportDoc, y: number) {
  const height = pdf.internal.pageSize.getHeight();
  // Room to sign (14 mm), the line and two lines of text, clear of the footer.
  if (y + 24 > height - 14) {
    pdf.addPage();
    runningHead(pdf, doc);
    y = 20;
  }
  y += 14;
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.3);
  pdf.line(MARGIN, y, MARGIN + 75, y);
  pdf.setFont("Archivo", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(...MUTED);
  pdf.text("Firma del docente", MARGIN, y + 4.5);
  if (doc.section.teacherName) {
    pdf.setFont("Archivo", "bold");
    pdf.setTextColor(...INK);
    pdf.text(displayName(doc.section.teacherName), MARGIN, y + 9);
  }
}

export async function writePdf(doc: ExportDoc, { generatedAt, loadFont = fromSite }: { generatedAt: string; loadFont?: FontLoader }): Promise<Blob> {
  const [{ jsPDF }, fonts] = await Promise.all([import("jspdf"), Promise.all(FONTS.map(([file]) => loadFont(file)))]);
  const pdf = new jsPDF({ orientation: doc.orientation, unit: "mm", format: "a4", compress: true });
  pdf.setProperties({ title: `${doc.title} · ${doc.section.subjectCode} Gr ${doc.section.sectionNumber}`, creator: "GradesManager" });
  FONTS.forEach(([file, family, style], i) => {
    pdf.addFileToVFS(file, base64(fonts[i]));
    pdf.addFont(file, family, style);
  });

  let y = head(pdf, doc, generatedAt);
  for (const [i, table] of doc.pdf.entries()) {
    if (table.heading) {
      // A part that asks for its own page gets one; otherwise it follows, unless its heading would sit alone at the foot.
      if (i > 0 && (table.newPage || y + 30 > pdf.internal.pageSize.getHeight() - 20)) {
        pdf.addPage();
        runningHead(pdf, doc);
        y = 20;
      } else if (i > 0) {
        y += 8;
      }
      pdf.setFont("SourceSerif", "bold");
      pdf.setFontSize(13);
      pdf.setTextColor(...INK);
      pdf.text(table.heading, MARGIN, y + 2);
      y += 6;
    }
    y = await drawTable(pdf, doc, table, y);
  }
  if (doc.signature) signature(pdf, doc, y);

  const total = String(pdf.getNumberOfPages());
  for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
    pdf.setPage(page);
    footer(pdf, doc, page, total);
  }
  return pdf.output("blob");
}
