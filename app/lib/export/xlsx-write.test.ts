import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { BOOK, SECTION } from "~/test/export-book";
import { readWorkbook } from "../matr43/xlsx";
import { activityDoc, finalDoc, gradebookDoc, type ExportDoc } from "./document";
import { sheetNames, writeWorkbook } from "./xlsx-write";

const texts = (bytes: Uint8Array) => readWorkbook(bytes).map((sheet) => sheet.map((r) => r.cells.map((c) => c.text)));
const file = (bytes: Uint8Array, name: string) => strFromU8(unzipSync(bytes, { filter: (f) => f.name === name })[name]);

describe("sheetNames", () => {
  it("keeps names within 31 characters, without the characters Excel refuses, and unique", () => {
    const long = "Taller de requisitos funcionales y no funcionales";
    const names = sheetNames([...Array.from({ length: 11 }, () => long), "Caso 1: ¿a/b?", "history", "  "]);
    expect(names.every((n) => n.length <= 31)).toBe(true);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
    expect(names[10]).toBe("Taller de requisitos funci (11)");
    expect(names.slice(11)).toEqual(["Caso 1  ¿a b", "Historial", "Hoja"]);
  });
});

describe("writeWorkbook", () => {
  it("writes the title block, the header and one row per student", () => {
    const [sheet] = texts(writeWorkbook(finalDoc(BOOK, SECTION)));
    expect(sheet[0]).toEqual(["Definitivas"]);
    expect(sheet[1]).toEqual(["ISI-301 · GRUPO 01 · 2026B · Ingeniería de Software I"]);
    expect(sheet[2][0]).toMatch(/^Docente: Laura Docente · 2 estudiantes/);
    expect(sheet[3]).toEqual(["2 estudiantes tienen notas pendientes: cuentan como 0 o quedan sin nota."]);
    expect(sheet[4]).toEqual(["N.º", "Código", "Estudiante", "Corte 1\n30\u00a0%", "Corte 2\n70\u00a0%", "Puntos\nganados", "Definitiva", "Pérdida por\ninasistencia"]);
    expect(sheet[5]).toEqual(["1", "2220270001", "Ana Prueba", "3.8", "0.017", "1.16", "No"]);
    expect(sheet[6]).toEqual(["2", "2220270002", "Bruno Ensayo", "1.5", "0.45", "Sí (7 de 32)"]);
    expect(sheet.at(-1)).toEqual(["* Faltan notas: lo que falta cuenta como 0 hasta que se califique."]);
  });

  it("writes the band rows above the header and a sheet per activity", () => {
    const bytes = writeWorkbook(gradebookDoc(BOOK, SECTION));
    const sheets = texts(bytes);
    expect(sheets).toHaveLength(5);
    expect(sheets[0][4]).toEqual(["Corte 1 · 30\u00a0%", "Corte 2 · 70\u00a0%"]);
    expect(sheets[0][5]).toEqual(["Talleres · 20\u00a0%", "10\u00a0%", "70\u00a0%"]);
    expect(file(bytes, "xl/workbook.xml")).toContain('<sheet name="Sábana"');
  });

  it("freezes the header and student columns, hides gridlines and repeats the header when printing", () => {
    const bytes = writeWorkbook(activityDoc(BOOK, SECTION, "t1"));
    const sheet = file(bytes, "xl/worksheets/sheet1.xml");
    // Title, code line, facts, warning, blank row, header: the header is row 6.
    expect(sheet).toContain('<pane xSplit="3" ySplit="6" topLeftCell="D7"');
    expect(sheet).toContain('showGridLines="0"');
    expect(sheet).toContain('orientation="landscape"');
    expect(file(bytes, "xl/workbook.xml")).toContain(`<definedName name="_xlnm.Print_Titles" localSheetId="0">'Taller 1'!$6:$6</definedName>`);
  });

  it("only points cells at styles that exist", () => {
    const bytes = writeWorkbook(gradebookDoc(BOOK, SECTION));
    const count = Number(/<cellXfs count="(\d+)"/.exec(file(bytes, "xl/styles.xml"))![1]);
    const used = [1, 2, 3, 4, 5].flatMap((i) => [...file(bytes, `xl/worksheets/sheet${i}.xml`).matchAll(/ s="(\d+)"/g)].map((m) => Number(m[1])));
    expect(Math.max(...used)).toBeLessThan(count);
  });

  it("drops characters XML forbids", () => {
    const doc: ExportDoc = {
      ...finalDoc(BOOK, SECTION),
      excel: [{ name: "Notas & <uso>", columns: [{ label: "Estudiante", width: 20 }], rows: [["Ana\u0001 Prueba"], ["Ñandú"]], fixed: 1 }],
    };
    const [sheet] = texts(writeWorkbook(doc));
    expect(sheet.slice(-2)).toEqual([["Ana Prueba"], ["Ñandú"]]);
  });
});
