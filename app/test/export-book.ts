import type { ExportBook, SectionInfo } from "~/lib/export/document";

/**
 * An invented gradebook for the export tests: two periods, a group of two
 * activities (one with a rubric), a single-activity category and an
 * unpublished final. Names and codes are made up.
 */
export const SECTION: SectionInfo = {
  subjectCode: "ISI-301",
  subjectName: "INGENIERÍA DE SOFTWARE I",
  sectionNumber: "01",
  termCode: "2026B",
  teacherName: "LAURA DOCENTE",
};

export const BOOK: ExportBook = {
  planTotal: 10000,
  periods: [
    {
      id: "c1",
      name: "Corte 1",
      weight: 3000,
      categories: [
        {
          id: "talleres",
          name: "Talleres",
          weight: 2000,
          kind: "group",
          activities: [
            {
              id: "t1",
              name: "Taller 1",
              published: true,
              criteria: [
                { id: "cr1", name: "Diagrama", weight: 6000, kind: "scale", maxPoints: null },
                { id: "cr2", name: "Pruebas", weight: 4000, kind: "points", maxPoints: 1000 },
              ],
            },
            { id: "t2", name: "Taller 2", published: true, criteria: [] },
          ],
        },
        { id: "parcial", name: "Parcial 1", weight: 1000, kind: "single", activities: [{ id: "p1", name: "Parcial 1", published: true, criteria: [] }] },
      ],
    },
    {
      id: "c2",
      name: "Corte 2",
      weight: 7000,
      categories: [{ id: "final", name: "Final", weight: 7000, kind: "single", activities: [{ id: "f1", name: "Final", published: false, criteria: [] }] }],
    },
    { id: "c3", name: "Corte 3", weight: 0, categories: [] },
  ],
  rows: [
    {
      code: "2220270001",
      name: "ANA PRUEBA",
      activities: { t1: "4.20", t2: null, p1: "3.00", f1: null },
      exempt: ["t2"],
      categories: { talleres: { grade: "4.20", complete: true }, parcial: { grade: "3.00", complete: true }, final: { grade: null, complete: false } },
      periods: { c1: { grade: "3.80", complete: true }, c2: { grade: null, complete: false } },
      current: { points: "1.14" },
      bonus: 17,
      final: { grade: "1.16", complete: false },
      attendance: { failed: false, unexcused: 0, planned: 32 },
      values: { cr1: 450, cr2: 800 },
      marks: {
        t1: { late: true, notSubmitted: false, exempt: false, feedback: "Buen trabajo" },
        t2: { late: false, notSubmitted: false, exempt: true, feedback: "" },
      },
    },
    {
      code: "2220270002",
      name: "BRUNO ENSAYO",
      activities: { t1: null, t2: "2.00", p1: "2.50", f1: null },
      exempt: [],
      categories: { talleres: { grade: "1.00", complete: false }, parcial: { grade: "2.50", complete: true }, final: { grade: null, complete: false } },
      periods: { c1: { grade: "1.50", complete: false }, c2: { grade: null, complete: false } },
      current: { points: "0.45" },
      bonus: 0,
      final: { grade: "0.45", complete: false },
      attendance: { failed: true, unexcused: 7, planned: 32 },
      values: {},
      marks: {},
    },
  ],
};
