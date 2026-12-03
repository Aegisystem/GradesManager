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
    // The next block's title rows are not counted as unreadable students.
    expect(blocks.map((b) => b.skipped)).toEqual([0, 0]);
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

  it("reads nothing from a table whose ID column it cannot recognize, so an ID can never pass for a code", () => {
    const cells = { ...GROUP_02 };
    cells["J18"] = "Documento de la persona";
    cells["F19"] = ""; // first student has no code: the ID number must not take its place
    const [block] = parse(cells);
    expect(block.students).toEqual([]);
    expect(JSON.stringify(block)).not.toMatch(/9000000001|9000000002/);
  });

  it("accepts the ID header written as N° Identificación", () => {
    const [block] = parse({ ...GROUP_02, J18: "N° Identificación" });
    expect(block.students).toHaveLength(2);
  });

  it("strips the report's (*) and (X) marks from codes and counts rows it could not read", () => {
    const [block] = parse({ ...GROUP_02, F19: "*2220270001", O20: "" });
    expect(block.students.map((s) => s.code)).toEqual(["2220270001"]);
    expect(block.skipped).toBe(1);
  });

  it("leaves the teacher empty when the Docente label has no name, instead of taking the next row", () => {
    const cells = { ...GROUP_02 };
    delete (cells as Record<string, string>)["H14"];
    const [block] = parse(cells);
    expect(block.teacherName).toBeNull();
    expect(block.students).toHaveLength(2);
  });

  it("finds the term when the report writes Período with an accent", () => {
    const [block] = parse({ ...GROUP_02, K4: "Sede: Sede Principal, Período: 2027B, programa: X" });
    expect(block.termCode).toBe("2027B");
  });

  it("merges a section that the report repeats on a second page", () => {
    const again = matr43Block(39, {
      term: "2027A",
      subject: ["22A57", "INGENIERIA DE SOFTWARE"],
      section: "02",
      teacher: "DOCENTE DE PRUEBA",
      students: [
        ["2220270002", "9000000002", "RUIZ LOPEZ BRUNO", "bruno.ruiz@estudiantes.example.edu", "3000000002"],
        ["2220270009", "9000000009", "NUEVA PERSONA", "nueva@estudiantes.example.edu", "3000000009"],
      ],
    });
    const blocks = parse({ ...GROUP_02, ...again });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].students.map((s) => s.code)).toEqual(["2220270001", "2220270002", "2220270009"]);
  });

  it("returns no blocks for a workbook that is not a MATR43", () => {
    expect(parse({ A1: "Nombre", B1: "Nota", A2: "Ana", B2: "4.5" })).toEqual([]);
  });
});
