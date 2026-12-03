import { and, asc, eq, isNull } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { activity, category, criterion, gradingPeriod, section, teacher, term } from "~/db/schema";
import { normalizeEmail } from "~/lib/email";
import type { Actor } from "~/lib/permissions";
import { assertCan } from "./forbidden";
import { isUniqueViolation, sectionRoleOf } from "./sections.server";

/**
 * Duplicating a section (ADR 0002): the copy gets its own evaluation plan,
 * activities, rubrics and brief links, and nothing else. No students, grades,
 * teams, teaching assistants or History. It is independent from then on.
 */

type Person = { email: string; emailVerified: boolean };
type Target = { termCode: unknown; sectionNumber: unknown };
export type DuplicateResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

export async function duplicateSection(db: Db, actor: Actor, person: Person, sourceId: string, target: Target): Promise<DuplicateResult> {
  assertCan(actor, "manageSection", { role: await sectionRoleOf(db, person, sourceId) });
  assertCan(actor, "createSection");
  const me = await db
    .select({ id: teacher.id })
    .from(teacher)
    .where(and(eq(teacher.email, normalizeEmail(person.email)), isNull(teacher.deactivatedAt)))
    .get();
  if (!me) return { ok: false, error: "Para crear grupos necesitas que el administrador te invite como docente." };

  const termCode = typeof target.termCode === "string" ? target.termCode.trim().toUpperCase() : "";
  const sectionNumber = typeof target.sectionNumber === "string" ? target.sectionNumber.trim().toUpperCase() : "";
  const termRow = await db.select({ id: term.id }).from(term).where(eq(term.code, termCode)).get();
  if (!termRow) return { ok: false, error: "Elige un periodo que exista.", field: "termCode" };
  if (!/^[A-Z0-9]{1,4}$/.test(sectionNumber)) return { ok: false, error: "Escribe el número del grupo, por ejemplo 02.", field: "sectionNumber" };

  const source = await db.select().from(section).where(eq(section.id, sourceId)).get();
  if (!source) return { ok: false, error: "No encontramos el grupo de origen." };
  const [periods, categories, activities, criteria] = await Promise.all([
    db.select().from(gradingPeriod).where(eq(gradingPeriod.sectionId, sourceId)).orderBy(asc(gradingPeriod.position)),
    db.select().from(category).where(eq(category.sectionId, sourceId)),
    db.select().from(activity).where(eq(activity.sectionId, sourceId)),
    db
      .select({ c: criterion })
      .from(criterion)
      .innerJoin(activity, eq(activity.id, criterion.activityId))
      .where(eq(activity.sectionId, sourceId)),
  ]);

  // Fresh ids for everything, mapped from the source's.
  const now = new Date();
  const id = crypto.randomUUID();
  const newId = new Map<string, string>();
  const map = (old: string) => {
    let next = newId.get(old);
    if (!next) newId.set(old, (next = crypto.randomUUID()));
    return next;
  };
  const statements = [
    db.insert(section).values({
      id,
      termId: termRow.id,
      subjectCode: source.subjectCode,
      subjectName: source.subjectName,
      sectionNumber,
      teacherId: me.id,
      teacherName: source.teacherName,
      createdAt: now,
      updatedAt: now,
    }),
    ...periods.map((p) => db.insert(gradingPeriod).values({ ...p, id: map(p.id), sectionId: id, reportsOn: null })),
    ...categories.map((c) => db.insert(category).values({ ...c, id: map(c.id), sectionId: id, gradingPeriodId: map(c.gradingPeriodId) })),
    // Activities start unpublished in the copy.
    ...activities.map((a) =>
      db.insert(activity).values({ ...a, id: map(a.id), sectionId: id, categoryId: map(a.categoryId), publishedAt: null, publishedBy: null }),
    ),
    ...criteria.map(({ c }) => db.insert(criterion).values({ ...c, id: map(c.id), activityId: map(c.activityId) })),
  ];
  try {
    await runAll(db, statements);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { ok: false, error: `Ya existe el grupo ${source.subjectCode} Gr ${sectionNumber} en ${termCode}.`, field: "sectionNumber" };
  }
  return { ok: true, id };
}
