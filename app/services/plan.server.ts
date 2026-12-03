import { and, asc, count, eq, isNotNull, max, sum } from "drizzle-orm";

import type { Db } from "~/db/client";
import { activity, category, criterion, criterionGrade, gradingPeriod, section, term } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { parseBriefUrl, parseMaxPoints, parseName, parseOptionalDate, parseWeight } from "~/lib/plan/plan-input";
import { checkWeights, FULL } from "~/lib/plan/weights";
import { assertCan, Forbidden } from "./forbidden";
import { isUniqueViolation, sectionRoleOf } from "./sections.server";

/**
 * The evaluation plan of one section: grading periods, categories with
 * weights, activities and their rubrics. Every function checks that the
 * person may edit this section's plan and that each id belongs to it.
 */
export type PlanContext = {
  db: Db;
  actor: Actor;
  person: { email: string; emailVerified: boolean };
  sectionId: string;
};

type Failure = { ok: false; error: string; field?: string };
type Done = { ok: true } | Failure;
type Created = { ok: true; id: string } | Failure;

const DEFAULT_PERIODS = ["Corte 1", "Corte 2", "Corte 3"];

function sectionHeader(ctx: PlanContext) {
  return ctx.db
    .select({
      id: section.id,
      termCode: term.code,
      subjectCode: section.subjectCode,
      subjectName: section.subjectName,
      sectionNumber: section.sectionNumber,
    })
    .from(section)
    .innerJoin(term, eq(term.id, section.termId))
    .where(eq(section.id, ctx.sectionId))
    .get();
}

/** The section must exist and the person must be allowed to edit its plan. Returns its header. */
async function authorize(ctx: PlanContext) {
  const [header, role] = await Promise.all([sectionHeader(ctx), sectionRoleOf(ctx.db, ctx.person, ctx.sectionId)]);
  if (!header) throw new Forbidden("editEvaluationPlan");
  assertCan(ctx.actor, "editEvaluationPlan", { role });
  return header;
}

const PUBLISHED =
  "Esta actividad ya está publicada. Cambiar su rúbrica, su peso, su componente o la entrega a tiempo será un cambio de plan con motivo, que llega en una próxima versión.";

const fail = (error: string, field?: string): Failure => ({ ok: false, error, field });
const onField = (field: string) => (f: { ok: false; error: string }): Failure => ({ ...f, field });

/** Sections start with three grading periods; created on first use. */
async function ensureDefaultPeriods(db: Db, sectionId: string) {
  const [{ value }] = await db.select({ value: count() }).from(gradingPeriod).where(eq(gradingPeriod.sectionId, sectionId));
  if (value > 0) return;
  await db
    .insert(gradingPeriod)
    .values(DEFAULT_PERIODS.map((name, position) => ({ id: crypto.randomUUID(), sectionId, name, position, reportsOn: null })))
    .onConflictDoNothing();
}

// ---- Ownership: an id is only usable inside its own section. ----

function periodOf(ctx: PlanContext, id: string) {
  return ctx.db
    .select({ id: gradingPeriod.id })
    .from(gradingPeriod)
    .where(and(eq(gradingPeriod.id, id), eq(gradingPeriod.sectionId, ctx.sectionId)))
    .get();
}

function categoryOf(ctx: PlanContext, id: string) {
  return ctx.db
    .select({ id: category.id, gradingPeriodId: category.gradingPeriodId, weight: category.weight })
    .from(category)
    .where(and(eq(category.id, id), eq(category.sectionId, ctx.sectionId)))
    .get();
}

function activityOf(ctx: PlanContext, id: string) {
  return ctx.db
    .select({
      id: activity.id,
      publishedAt: activity.publishedAt,
      categoryId: activity.categoryId,
      requiresOnTime: activity.requiresOnTime,
    })
    .from(activity)
    .where(and(eq(activity.id, id), eq(activity.sectionId, ctx.sectionId)))
    .get();
}

/** A criterion of this section, and of `activityId` when given (the page it is edited from). */
function criterionOf(ctx: PlanContext, id: string, activityId?: string) {
  return ctx.db
    .select({ id: criterion.id, publishedAt: activity.publishedAt, kind: criterion.kind, maxPoints: criterion.maxPoints })
    .from(criterion)
    .innerJoin(activity, eq(activity.id, criterion.activityId))
    .where(
      and(
        eq(criterion.id, id),
        eq(activity.sectionId, ctx.sectionId),
        activityId === undefined ? undefined : eq(activity.id, activityId),
      ),
    )
    .get();
}

const NOT_HERE = {
  period: "No encontramos ese corte en este grupo.",
  category: "No encontramos ese componente en este grupo.",
  activity: "No encontramos esa actividad en este grupo.",
  criterion: "No encontramos ese criterio en este grupo.",
};

// ---- Reading ----

export async function getPlan(ctx: PlanContext) {
  const header = await authorize(ctx);
  const { db, sectionId } = ctx;
  const readPeriods = () =>
    db.select().from(gradingPeriod).where(eq(gradingPeriod.sectionId, sectionId)).orderBy(asc(gradingPeriod.position));

  const [firstPeriods, categories, activities, criteria] = await Promise.all([
    readPeriods(),
    db.select().from(category).where(eq(category.sectionId, sectionId)).orderBy(asc(category.position)),
    db.select().from(activity).where(eq(activity.sectionId, sectionId)).orderBy(asc(activity.position)),
    // Joined on the section rather than a list of ids: D1 caps bound parameters at 100.
    db
      .select({
        id: criterion.id,
        activityId: criterion.activityId,
        name: criterion.name,
        weight: criterion.weight,
        kind: criterion.kind,
        maxPoints: criterion.maxPoints,
      })
      .from(criterion)
      .innerJoin(activity, eq(activity.id, criterion.activityId))
      .where(eq(activity.sectionId, sectionId))
      .orderBy(asc(criterion.position)),
  ]);
  let periods = firstPeriods;
  if (periods.length === 0) {
    await ensureDefaultPeriods(db, sectionId);
    periods = await readPeriods();
  }
  const total = checkWeights(categories.map((c) => c.weight));

  const shapedActivities = activities.map((a) => {
    const own = criteria.filter((c) => c.activityId === a.id);
    const rubric = checkWeights(own.map((c) => c.weight));
    return {
      id: a.id,
      categoryId: a.categoryId,
      name: a.name,
      briefUrl: a.briefUrl,
      requiresOnTime: a.requiresOnTime,
      published: a.publishedAt !== null,
      criteria: own.map(({ id, name, weight, kind, maxPoints }) => ({ id, name, weight, kind, maxPoints })),
      rubricTotal: rubric.total,
      rubricComplete: rubric.complete,
      // Grades can be published only on a complete plan and a complete rubric.
      readyToPublish: total.complete && rubric.complete && own.length > 0,
    };
  });

  const shapedPeriods = periods.map((p) => {
    const own = categories
      .filter((c) => c.gradingPeriodId === p.id)
      .map((c) => ({
        id: c.id,
        gradingPeriodId: c.gradingPeriodId,
        name: c.name,
        weight: c.weight,
        activities: shapedActivities.filter((a) => a.categoryId === c.id),
      }));
    return {
      id: p.id,
      name: p.name,
      reportsOn: p.reportsOn,
      weight: own.reduce((sum, c) => sum + c.weight, 0),
      categories: own,
    };
  });

  return { section: header, periods: shapedPeriods, total: total.total, complete: total.complete };
}

/** Whether the section's category weights add up to 100 %, in one read. Callers check access first. */
export async function isPlanComplete(db: Db, sectionId: string) {
  const [row] = await db.select({ total: sum(category.weight) }).from(category).where(eq(category.sectionId, sectionId));
  return Number(row?.total ?? 0) === FULL;
}

// ---- Grading periods ----

async function nextPosition(db: Db, table: typeof gradingPeriod | typeof category | typeof activity, sectionId: string) {
  const [{ value }] = await db.select({ value: max(table.position) }).from(table).where(eq(table.sectionId, sectionId));
  return (value ?? -1) + 1;
}

export async function addPeriod(ctx: PlanContext, input: { name: unknown }): Promise<Created> {
  await authorize(ctx);
  const name = parseName(input.name, "El nombre del corte");
  if (!name.ok) return onField("name")(name);
  await ensureDefaultPeriods(ctx.db, ctx.sectionId);
  const id = crypto.randomUUID();
  // Two adds at once can pick the same position; the unique index refuses one, which retries.
  for (let attempt = 0; ; attempt++) {
    const position = await nextPosition(ctx.db, gradingPeriod, ctx.sectionId);
    try {
      await ctx.db.insert(gradingPeriod).values({ id, sectionId: ctx.sectionId, name: name.value, position, reportsOn: null });
      return { ok: true, id };
    } catch (error) {
      if (!isUniqueViolation(error) || attempt >= 3) throw error;
    }
  }
}

export async function updatePeriod(ctx: PlanContext, id: string, input: { name: unknown; reportsOn: unknown }): Promise<Done> {
  await authorize(ctx);
  if (!(await periodOf(ctx, id))) return fail(NOT_HERE.period);
  const name = parseName(input.name, "El nombre del corte");
  if (!name.ok) return onField("name")(name);
  const reportsOn = parseOptionalDate(input.reportsOn);
  if (!reportsOn.ok) return onField("reportsOn")(reportsOn);
  await ctx.db.update(gradingPeriod).set({ name: name.value, reportsOn: reportsOn.value }).where(eq(gradingPeriod.id, id));
  return { ok: true };
}

export async function deletePeriod(ctx: PlanContext, id: string): Promise<Done> {
  await authorize(ctx);
  if (!(await periodOf(ctx, id))) return fail(NOT_HERE.period);
  const [{ value: used }] = await ctx.db.select({ value: count() }).from(category).where(eq(category.gradingPeriodId, id));
  if (used > 0) return fail("Este corte tiene componentes. Muévelos a otro corte o bórralos primero.");
  const [{ value: periods }] = await ctx.db
    .select({ value: count() })
    .from(gradingPeriod)
    .where(eq(gradingPeriod.sectionId, ctx.sectionId));
  if (periods <= 1) return fail("El plan necesita al menos un corte.");
  await ctx.db.delete(gradingPeriod).where(eq(gradingPeriod.id, id));
  return { ok: true };
}

// ---- Categories ----

type CategoryInput = { periodId: string; name: unknown; weight: unknown };

async function checkCategory(ctx: PlanContext, input: CategoryInput) {
  if (!(await periodOf(ctx, input.periodId))) return fail(NOT_HERE.period, "periodId");
  const name = parseName(input.name, "El nombre del componente");
  if (!name.ok) return onField("name")(name);
  const weight = parseWeight(input.weight);
  if (!weight.ok) return onField("weight")(weight);
  return { ok: true as const, name: name.value, weight: weight.value };
}

export async function addCategory(ctx: PlanContext, input: CategoryInput): Promise<Created> {
  await authorize(ctx);
  const checked = await checkCategory(ctx, input);
  if (!checked.ok) return checked;
  const id = crypto.randomUUID();
  const position = await nextPosition(ctx.db, category, ctx.sectionId);
  await ctx.db.insert(category).values({
    id,
    sectionId: ctx.sectionId,
    gradingPeriodId: input.periodId,
    name: checked.name,
    weight: checked.weight,
    position,
  });
  return { ok: true, id };
}

export async function updateCategory(ctx: PlanContext, id: string, input: CategoryInput): Promise<Done> {
  await authorize(ctx);
  const current = await categoryOf(ctx, id);
  if (!current) return fail(NOT_HERE.category);
  const checked = await checkCategory(ctx, input);
  if (!checked.ok) return checked;
  if (checked.weight !== current.weight || input.periodId !== current.gradingPeriodId) {
    const published = await ctx.db
      .select({ id: activity.id })
      .from(activity)
      .where(and(eq(activity.categoryId, id), isNotNull(activity.publishedAt)))
      .get();
    if (published) return fail(PUBLISHED, checked.weight !== current.weight ? "weight" : "periodId");
  }
  await ctx.db
    .update(category)
    .set({ gradingPeriodId: input.periodId, name: checked.name, weight: checked.weight })
    .where(eq(category.id, id));
  return { ok: true };
}

export async function deleteCategory(ctx: PlanContext, id: string): Promise<Done> {
  await authorize(ctx);
  if (!(await categoryOf(ctx, id))) return fail(NOT_HERE.category);
  const [{ value }] = await ctx.db.select({ value: count() }).from(activity).where(eq(activity.categoryId, id));
  if (value > 0) return fail("Este componente tiene actividades. Bórralas primero.");
  await ctx.db.delete(category).where(eq(category.id, id));
  return { ok: true };
}

// ---- Activities ----

type ActivityInput = { categoryId: string; name: unknown; briefUrl: unknown; requiresOnTime?: boolean };

async function checkActivity(ctx: PlanContext, input: ActivityInput) {
  if (!(await categoryOf(ctx, input.categoryId))) return fail(NOT_HERE.category, "categoryId");
  const name = parseName(input.name, "El nombre de la actividad");
  if (!name.ok) return onField("name")(name);
  const briefUrl = parseBriefUrl(input.briefUrl);
  if (!briefUrl.ok) return onField("briefUrl")(briefUrl);
  return { ok: true as const, name: name.value, briefUrl: briefUrl.value };
}

export async function addActivity(ctx: PlanContext, input: ActivityInput): Promise<Created> {
  await authorize(ctx);
  const checked = await checkActivity(ctx, input);
  if (!checked.ok) return checked;
  const id = crypto.randomUUID();
  const position = await nextPosition(ctx.db, activity, ctx.sectionId);
  await ctx.db.insert(activity).values({
    id,
    sectionId: ctx.sectionId,
    categoryId: input.categoryId,
    name: checked.name,
    briefUrl: checked.briefUrl,
    requiresOnTime: input.requiresOnTime ?? true,
    position,
    publishedAt: null,
  });
  return { ok: true, id };
}

export async function updateActivity(ctx: PlanContext, id: string, input: ActivityInput): Promise<Done> {
  await authorize(ctx);
  const current = await activityOf(ctx, id);
  if (!current) return fail(NOT_HERE.activity);
  const checked = await checkActivity(ctx, input);
  if (!checked.ok) return checked;
  const requiresOnTime = input.requiresOnTime ?? true;
  if (current.publishedAt && input.categoryId !== current.categoryId) return fail(PUBLISHED, "categoryId");
  if (current.publishedAt && requiresOnTime !== current.requiresOnTime) return fail(PUBLISHED, "requiresOnTime");
  await ctx.db
    .update(activity)
    .set({
      categoryId: input.categoryId,
      name: checked.name,
      briefUrl: checked.briefUrl,
      requiresOnTime,
    })
    .where(eq(activity.id, id));
  return { ok: true };
}

export async function deleteActivity(ctx: PlanContext, id: string): Promise<Done> {
  await authorize(ctx);
  const found = await activityOf(ctx, id);
  if (!found) return fail(NOT_HERE.activity);
  if (found.publishedAt) return fail("Esta actividad ya está publicada y no se puede borrar.");
  await ctx.db.delete(activity).where(eq(activity.id, id));
  return { ok: true };
}

// ---- Rubric criteria ----

type CriterionInput = { name: unknown; weight: unknown; kind: unknown; maxPoints: unknown };

function checkCriterion(input: CriterionInput) {
  const name = parseName(input.name, "El nombre del criterio");
  if (!name.ok) return onField("name")(name);
  const weight = parseWeight(input.weight);
  if (!weight.ok) return onField("weight")(weight);
  if (input.kind !== "scale" && input.kind !== "points") return fail("Elige si el criterio se califica de 0 a 5 o por puntos.", "kind");
  if (input.kind === "scale") return { ok: true as const, name: name.value, weight: weight.value, kind: "scale" as const, maxPoints: null };
  const maxPoints = parseMaxPoints(input.maxPoints);
  if (!maxPoints.ok) return onField("maxPoints")(maxPoints);
  return { ok: true as const, name: name.value, weight: weight.value, kind: "points" as const, maxPoints: maxPoints.value };
}

export async function addCriterion(ctx: PlanContext, activityId: string, input: CriterionInput): Promise<Created> {
  await authorize(ctx);
  const target = await activityOf(ctx, activityId);
  if (!target) return fail(NOT_HERE.activity);
  if (target.publishedAt) return fail(PUBLISHED);
  const checked = checkCriterion(input);
  if (!checked.ok) return checked;
  const [{ value }] = await ctx.db
    .select({ value: max(criterion.position) })
    .from(criterion)
    .where(eq(criterion.activityId, activityId));
  const id = crypto.randomUUID();
  await ctx.db.insert(criterion).values({
    id,
    activityId,
    name: checked.name,
    weight: checked.weight,
    kind: checked.kind,
    maxPoints: checked.maxPoints,
    position: (value ?? -1) + 1,
  });
  return { ok: true, id };
}

export async function updateCriterion(
  ctx: PlanContext,
  id: string,
  input: CriterionInput,
  activityId?: string,
): Promise<Done> {
  await authorize(ctx);
  const target = await criterionOf(ctx, id, activityId);
  if (!target) return fail(NOT_HERE.criterion);
  if (target.publishedAt) return fail(PUBLISHED);
  const checked = checkCriterion(input);
  if (!checked.ok) return checked;
  if (checked.kind !== target.kind || checked.maxPoints !== target.maxPoints) {
    // Grades are stored on the criterion's own scale; changing it would rescale them silently.
    const graded = await ctx.db.select({ id: criterionGrade.criterionId }).from(criterionGrade).where(eq(criterionGrade.criterionId, id)).get();
    if (graded) {
      return fail(
        "Este criterio ya tiene notas. Cambiar cómo se califica alteraría esas notas; crea otro criterio si lo necesitas.",
        checked.kind !== target.kind ? "kind" : "maxPoints",
      );
    }
  }
  await ctx.db
    .update(criterion)
    .set({ name: checked.name, weight: checked.weight, kind: checked.kind, maxPoints: checked.maxPoints })
    .where(eq(criterion.id, id));
  return { ok: true };
}

export async function deleteCriterion(ctx: PlanContext, id: string, activityId?: string): Promise<Done> {
  await authorize(ctx);
  const target = await criterionOf(ctx, id, activityId);
  if (!target) return fail(NOT_HERE.criterion);
  if (target.publishedAt) return fail(PUBLISHED);
  await ctx.db.delete(criterion).where(eq(criterion.id, id));
  return { ok: true };
}
