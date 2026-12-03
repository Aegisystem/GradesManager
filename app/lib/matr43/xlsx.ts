import { strFromU8, unzipSync } from "fflate";

/**
 * Minimal .xlsx reader: every worksheet as rows of [column, text] cells.
 * Enough for the MATR43 report; no styles, formulas or dates.
 */
export type Cell = { col: number; text: string };
export type Row = { row: number; cells: Cell[] };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[entity] ?? whole;
  });
}

/** Text of every <t> inside a fragment, joined (rich text runs). */
function textOf(fragment: string): string {
  let out = "";
  for (const match of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += match[1];
  return decodeXml(out);
}

/** "AB12" → column number (A = 1). */
export function columnNumber(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function readSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
}

function readSheet(xml: string, shared: string[]): Row[] {
  const rows: Row[] = [];
  for (const rowMatch of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNumber = Number(/\br="(\d+)"/.exec(rowMatch[1])?.[1] ?? rows.length + 1);
    const cells: Cell[] = [];
    for (const cellMatch of rowMatch[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if (!ref) continue;
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      let text: string;
      if (type === "inlineStr") text = textOf(body);
      else {
        const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        if (value === undefined) continue;
        text = type === "s" ? (shared[Number(value)] ?? "") : decodeXml(value);
      }
      text = text.trim();
      if (text !== "") cells.push({ col: columnNumber(ref), text });
    }
    if (cells.length > 0) rows.push({ row: rowNumber, cells: cells.sort((a, b) => a.col - b.col) });
  }
  return rows;
}

/** All worksheets of a workbook, in file order (sheet1, sheet2, …). */
export function readWorkbook(bytes: Uint8Array): Row[][] {
  const files = unzipSync(bytes, {
    filter: (file) => file.name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(file.name),
  });
  const shared = readSharedStrings(files["xl/sharedStrings.xml"] && strFromU8(files["xl/sharedStrings.xml"]));
  return Object.keys(files)
    .filter((name) => name.startsWith("xl/worksheets/"))
    .sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]))
    .map((name) => readSheet(strFromU8(files[name]), shared));
}
