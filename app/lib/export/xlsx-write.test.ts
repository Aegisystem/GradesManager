import { describe, expect, it } from "vitest";

import { readWorkbook } from "../matr43/xlsx";
import { writeWorkbook } from "./xlsx-write";

describe("writeWorkbook", () => {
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
