import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { BOOK, SECTION } from "~/test/export-book";
import { activityDoc, finalDoc, gradebookDoc, periodDoc, studentDoc } from "./document";
import { cellText, writePdf, type FontLoader } from "./pdf-write";

const fromDisk: FontLoader = async (file) => {
  const bytes = await readFile(new URL(`../../../public/fonts/pdf/${file}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};

describe("cellText", () => {
  it("writes grades with 2 decimals and a decimal comma, and a dash for no grade", () => {
    expect(cellText({ v: 4.2 })).toBe("4,20");
    expect(cellText({ v: 1.5, incomplete: true })).toBe("1,50*");
    expect(cellText({ v: null })).toBe("—");
    expect(cellText({ v: 12, format: "int" })).toBe("12");
    expect(cellText({ v: 0.017, format: "bonus" })).toBe("+0,017");
    expect(cellText({ v: 0.5, format: "bonus" })).toBe("+0,5");
    expect(cellText({ v: "No cuenta" })).toBe("No cuenta");
  });
});

describe("writePdf", () => {
  it.each([
    ["a period", periodDoc(BOOK, SECTION, "c1")],
    ["the final grades", finalDoc(BOOK, SECTION)],
    ["an activity", activityDoc(BOOK, SECTION, "t1")],
    ["the Sábana", gradebookDoc(BOOK, SECTION)],
    [
      "a student's grades",
      studentDoc(
        {
          name: "ANA PRUEBA",
          current: { points: "4.20", evaluatedPercent: 20 },
          attendance: { failed: false, unexcused: 0, allowed: 6, planned: 32 },
          bonus: [],
          activities: [
            { name: "Taller 1", category: "Talleres", standaloneWeight: null, period: "Corte 1", feedback: "", grade: { state: "graded", fixed: "4.20" }, criteria: [{ name: "Diagrama", weight: 10000, shown: "4,2 de 5" }] },
          ],
        },
        SECTION,
      ),
    ],
  ])("writes %s as a PDF with the app's fonts", async (_, doc) => {
    const blob = await writePdf(doc, { generatedAt: "4 dic 2026, 10:00", loadFont: fromDisk });
    const head = new TextDecoder("latin1").decode(new Uint8Array(await blob.arrayBuffer()).subarray(0, 2048));
    expect(head.startsWith("%PDF-")).toBe(true);
    expect(blob.size).toBeGreaterThan(20_000);
  });

  it("starts each period of the Sábana on its own page", async () => {
    const blob = await writePdf(gradebookDoc(BOOK, SECTION), { generatedAt: "4 dic 2026, 10:00", loadFont: fromDisk });
    const text = new TextDecoder("latin1").decode(new Uint8Array(await blob.arrayBuffer()));
    expect(/\/Count (\d+)/.exec(text)?.[1]).toBe("3");
  });
});
