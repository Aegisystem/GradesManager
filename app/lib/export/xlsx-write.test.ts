import { describe, expect, it } from "vitest";

import { readWorkbook } from "../matr43/xlsx";
import { writeWorkbook } from "./xlsx-write";

describe("writeWorkbook", () => {
  it("drops characters XML forbids and keeps duplicate sheet names within 31 characters", () => {
    const long = "Taller de requisitos funcionales y no funcionales";
    const sheets = Array.from({ length: 11 }, () => ({ name: long, rows: [["Ana\u0001 Prueba"]] }));
    const read = readWorkbook(writeWorkbook(sheets));
    expect(read).toHaveLength(11);
    expect(read[10][0].cells[0].text).toBe("Ana Prueba");
  });

  it("writes sheets that read back cell by cell", () => {
    const bytes = writeWorkbook([
      { name: "Definitivas", rows: [["Código", "Definitiva"], ["2220270001", 4.5], ["2220270002", null]] },
      { name: "Taller 1: Casos & <uso>", rows: [["Ñandú", 3]] },
    ]);
    const [first, second] = readWorkbook(bytes);
    expect(first.map((r) => r.cells.map((c) => c.text))).toEqual([["Código", "Definitiva"], ["2220270001", "4.5"], ["2220270002"]]);
    expect(second[0].cells.map((c) => c.text)).toEqual(["Ñandú", "3"]);
  });
});
