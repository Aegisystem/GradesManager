import { describe, expect, it } from "vitest";

import { parseImportRequest } from "./roster-import";

const block = {
  termCode: "2027A",
  subjectCode: "22A57",
  subjectName: "INGENIERIA DE SOFTWARE",
  sectionNumber: "01",
  teacherName: "DOCENTE DE PRUEBA",
  students: [{ code: "2220270001", name: "PEREZ GOMEZ ANA", email: "Ana.Perez@Example.edu" }],
};

describe("parseImportRequest", () => {
  it("accepts blocks and normalizes emails", () => {
    const result = parseImportRequest({ blocks: [block] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.blocks[0].students[0].email).toBe("ana.perez@example.edu");
  });

  it("drops any field it does not know, such as an ID number sent by a modified client", () => {
    const sneaky = { ...block, students: [{ ...block.students[0], idNumber: "9000000001", phone: "3000000001" }] };
    const result = parseImportRequest({ blocks: [sneaky] });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/9000000001|3000000001/);
  });

  it("rejects payloads that are not blocks", () => {
    for (const bad of [null, "x", {}, { blocks: "x" }, { blocks: [] }]) {
      expect(parseImportRequest(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it("rejects invalid students", () => {
    for (const student of [
      { code: "abc", name: "A B", email: "a@b.co" },
      { code: "2220270001", name: "", email: "a@b.co" },
      { code: "2220270001", name: "A B", email: "no-es-correo" },
    ]) {
      expect(parseImportRequest({ blocks: [{ ...block, students: [student] }] }).ok).toBe(false);
    }
  });

  it("rejects a block that lists the same student code twice", () => {
    const twice = { ...block, students: [block.students[0], block.students[0]] };
    expect(parseImportRequest({ blocks: [twice] }).ok).toBe(false);
  });

  it("rejects oversized requests", () => {
    const many = Array.from({ length: 301 }, (_, i) => ({ code: String(2220270000 + i), name: "A B", email: `e${i}@x.co` }));
    expect(parseImportRequest({ blocks: [{ ...block, students: many }] }).ok).toBe(false);
    expect(parseImportRequest({ blocks: Array.from({ length: 21 }, () => block) }).ok).toBe(false);
  });
});
