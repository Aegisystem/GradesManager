import { describe, expect, it } from "vitest";

import { parseMatr43 } from "./matr43";
import { readWorkbook } from "./xlsx";
import { buildXlsx, matr43Block } from "~/test/xlsx-fixture";

// Invented people. Codes, ID numbers and phones are fake and only check the parser.
const GROUP_02 = matr43Block(1, {
  term: "2027A",
  subject: ["22A57", "INGENIERIA DE SOFTWARE"],
  section: "02",
  teacher: "DOCENTE DE PRUEBA",
  students: [
    ["2220270001", "9000000001", "PEREZ GOMEZ ANA", "ana.perez@estudiantes.example.edu", "3000000001"],
    ["2220270002", "9000000002", "RUIZ  LOPEZ BRUNO", "Bruno.Ruiz@Estudiantes.example.edu", "3000000002"],
  ],
});
const GROUP_01 = matr43Block(39, {
  term: "2027A",
  subject: ["22A57", "INGENIERIA DE SOFTWARE"],
  section: "01",
  teacher: "DOCENTE DE PRUEBA",
  students: [["2220270003", "9000000003", "DIAZ MORA CARLA", "carla.diaz@estudiantes.example.edu", "3000000003"]],
});

function parse(cells: Record<string, string>, sharedStrings = false) {
  return parseMatr43(readWorkbook(buildXlsx(cells, { sharedStrings })));
}

describe("parseMatr43", () => {
  it("finds every section block in file order", () => {
    const blocks = parse({ ...GROUP_02, ...GROUP_01 });
    expect(blocks.map((b) => [b.termCode, b.subjectCode, b.subjectName, b.sectionNumber, b.teacherName])).toEqual([
      ["2027A", "22A57", "INGENIERIA DE SOFTWARE", "02", "DOCENTE DE PRUEBA"],
      ["2027A", "22A57", "INGENIERIA DE SOFTWARE", "01", "DOCENTE DE PRUEBA"],
    ]);
  });

  it("keeps code, name and lowercased email in roster order", () => {
    const [block] = parse(GROUP_02);
    expect(block.students).toEqual([
      { code: "2220270001", name: "PEREZ GOMEZ ANA", email: "ana.perez@estudiantes.example.edu" },
      { code: "2220270002", name: "RUIZ LOPEZ BRUNO", email: "bruno.ruiz@estudiantes.example.edu" },
    ]);
  });

  it("never returns ID numbers or phone numbers", () => {
    const text = JSON.stringify(parse({ ...GROUP_02, ...GROUP_01 }));
    for (const secret of ["9000000001", "9000000002", "9000000003", "3000000001", "3000000002", "3000000003"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("reads workbooks that store text as shared strings", () => {
    const [block] = parse(GROUP_02, true);
    expect(block.students).toHaveLength(2);
    expect(block.sectionNumber).toBe("02");
  });

  it("returns no blocks for a workbook that is not a MATR43", () => {
    expect(parse({ A1: "Nombre", B1: "Nota", A2: "Ana", B2: "4.5" })).toEqual([]);
  });
});
