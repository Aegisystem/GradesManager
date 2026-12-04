import { describe, expect, it } from "vitest";

import { finalSheet, gradebookSheets, pendingIn, periodSheet, type ExportBook } from "./exports";

const book: ExportBook = {
  periods: [
    {
      id: "c1",
      name: "Corte 1",
      weight: 10000,
      categories: [
        { id: "k", name: "Parciales", weight: 10000, activities: [{ id: "a", name: "Parcial 1", published: true, criteria: [{ id: "x", name: "Total" }] }] },
      ],
    },
  ],
  rows: [
    {
      code: "2220270001",
      name: "ANA PRUEBA",
      activities: { a: "2.99" },
      categories: { k: { grade: "2.99", complete: true } },
      periods: { c1: { grade: "2.99", complete: true } },
      current: { points: "3.00" },
      bonus: 1,
      final: { grade: "3.00", complete: true },
      attendance: { failed: true, unexcused: 5, planned: 16 },
      values: { x: 299 },
      marks: { a: { late: false, notSubmitted: false, feedback: "Bien" } },
    },
    {
      code: "2220270002",
      name: "BRUNO PRUEBA",
      activities: { a: null },
      categories: { k: { grade: null, complete: false } },
      periods: { c1: { grade: null, complete: false } },
      current: { points: "0.00" },
      bonus: 0,
      final: { grade: "0.00", complete: false },
      attendance: { failed: false, unexcused: 0, planned: 16 },
      values: {},
      marks: {},
    },
  ],
};

describe("exports", () => {
  it("report code and grade with 2 decimals in roster order, flagging attendance failure", () => {
    expect(finalSheet(book)[0].rows).toEqual([
      ["Código", "Definitiva", "Pérdida por inasistencia"],
      ["2220270001", 3, "Sí (5 de 16)"],
      ["2220270002", 0, "No"],
    ]);
    expect(periodSheet(book, "c1")[0].rows.slice(1)).toEqual([
      ["2220270001", 2.99],
      // Nothing graded in the period: an empty cell, not a silent 0 (ADR 0003).
      ["2220270002", null],
    ]);
  });

  it("warn while anyone is Pending", () => {
    expect(pendingIn(book)).toBe(1);
    expect(pendingIn(book, "c1")).toBe(1);
  });

  it("back up the whole gradebook: a summary sheet plus one sheet per activity with its criteria", () => {
    const sheets = gradebookSheets(book);
    expect(sheets.map((s) => s.name)).toEqual(["Sábana", "Parcial 1"]);
    expect(sheets[1].rows[0]).toEqual(["Código", "Nombre", "Total", "Tarde", "No entregó", "No cuenta", "Nota", "Observación"]);
    expect(sheets[1].rows[1]).toEqual(["2220270001", "ANA PRUEBA", 2.99, null, null, null, 2.99, "Bien"]);
  });

  it("say «No cuenta» where an activity does not count for a student, never an empty cell", () => {
    const [bruno] = book.rows.slice(1);
    const exempt = { ...bruno, exempt: ["a"], marks: { a: { late: false, notSubmitted: false, exempt: true, feedback: "" } } };
    const sheets = gradebookSheets({ ...book, rows: [exempt] });
    expect(sheets[0].rows[1].slice(0, 3)).toEqual(["2220270002", "BRUNO PRUEBA", "No cuenta"]);
    expect(sheets[1].rows[1]).toEqual(["2220270002", "BRUNO PRUEBA", null, null, null, "Sí", "No cuenta", null]);
  });
});
