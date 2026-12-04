import { and, asc, count, eq, isNotNull, isNull, max, sql, sum } from "drizzle-orm";

import type { Db } from "~/db/client";
import { activity, category, criterion, criterionGrade, gradingPeriod, section, term } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { parseBriefUrl, parseMaxPoints, parseName, parseOptionalDate, parseWeight } from "~/lib/plan/plan-input";
import { checkWeights, formatPercent, FULL } from "~/lib/plan/weights";
import { parseReason } from "~/lib/reason";
import { runAll } from "~/db/batch";
import { assertCan, Forbidden } from "./forbidden";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { recordEntry, recordEntryIf } from "./history.server";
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
  "Esta actividad ya está publicada. Para cambiar los pesos de su rúbrica, usa «Cambiar pesos de la rúbrica» con un motivo; sus criterios y su componente ya no cambian.";
const PLAN_CHANGE =
  "Ya hay notas publicadas: cambiar pesos es un cambio de plan. Usa «Cambiar pesos del plan» y escribe el motivo; tus estudiantes lo verán.";

/** Whether anything in the section is published; from then on weight changes are Plan Changes. */
async function anyPublished(ctx: PlanContext) {
  return (await ctx.db
    .select({ id: activity.id })
    .from(activity)
    .where(and(eq(activity.sectionId, ctx.sectionId), isNotNull(activity.publishedAt)))
    .get()) !== undefined;
}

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
    .select({ id: category.id, gradingPeriodId: category.gradingPeriodId, weight: category.weight, kind: category.kind })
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
      byTeam: activity.byTeam,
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
      byTeam: a.byTeam,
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
        kind: c.kind,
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const checked = await checkCategory(ctx, input);
  if (!checked.ok) return checked;
  // After publishing a new category starts at 0 %; giving it weight is a Plan Change.
  if (checked.weight !== 0 && (await anyPublished(ctx))) return fail(PLAN_CHANGE, "weight");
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const current = await categoryOf(ctx, id);
  if (!current) return fail(NOT_HERE.category);
  const checked = await checkCategory(ctx, input);
  if (!checked.ok) return checked;
  if (checked.weight !== current.weight && (await anyPublished(ctx))) return fail(PLAN_CHANGE, "weight");
  if (input.periodId !== current.gradingPeriodId) {
    const published = await ctx.db
      .select({ id: activity.id })
      .from(activity)
      .where(and(eq(activity.categoryId, id), isNotNull(activity.publishedAt)))
      .get();
    if (published) return fail("Este componente tiene actividades publicadas y ya no cambia de corte.", "periodId");
  }
  await runAll(ctx.db, [
    ctx.db.update(category).set({ gradingPeriodId: input.periodId, name: checked.name, weight: checked.weight }).where(eq(category.id, id)),
    // A standalone activity and its item in the plan are one thing: they share the name.
    ...(current.kind === "single" ? [ctx.db.update(activity).set({ name: checked.name }).where(eq(activity.categoryId, id))] : []),
  ]);
  return { ok: true };
}

/**
 * A standalone activity: one item of the plan with its own weight (e.g. Parcial 1 · 10 %), graded directly.
 * Underneath it is a category of kind "single" holding that one activity, so the grade math is unchanged.
 */
export async function addStandaloneActivity(
  ctx: PlanContext,
  input: { periodId: string; name: unknown; weight: unknown; briefUrl?: unknown },
): Promise<Created> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const checked = await checkCategory(ctx, { periodId: input.periodId, name: input.name, weight: input.weight });
  if (!checked.ok) return checked;
  if (checked.weight !== 0 && (await anyPublished(ctx))) return fail(PLAN_CHANGE, "weight");
  const briefUrl = parseBriefUrl(input.briefUrl ?? "");
  if (!briefUrl.ok) return onField("briefUrl")(briefUrl);
  const categoryId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const [categoryPosition, activityPosition] = await Promise.all([
    nextPosition(ctx.db, category, ctx.sectionId),
    nextPosition(ctx.db, activity, ctx.sectionId),
  ]);
  await runAll(ctx.db, [
    ctx.db.insert(category).values({
      id: categoryId,
      sectionId: ctx.sectionId,
      gradingPeriodId: input.periodId,
      name: checked.name,
      weight: checked.weight,
      kind: "single",
      position: categoryPosition,
    }),
    ctx.db.insert(activity).values({
      id,
      sectionId: ctx.sectionId,
      categoryId,
      name: checked.name,
      briefUrl: briefUrl.value,
      requiresOnTime: true,
      position: activityPosition,
      publishedAt: null,
    }),
  ]);
  return { ok: true, id };
}

export async function deleteCategory(ctx: PlanContext, id: string): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const found = await categoryOf(ctx, id);
  if (!found) return fail(NOT_HERE.category);
  if (found.weight !== 0 && (await anyPublished(ctx))) return fail(PLAN_CHANGE);
  const [{ value }] = await ctx.db.select({ value: count() }).from(activity).where(eq(activity.categoryId, id));
  if (value > 0) return fail("Este componente tiene actividades. Bórralas primero.");
  await ctx.db.delete(category).where(eq(category.id, id));
  return { ok: true };
}

// ---- Activities ----

type ActivityInput = { categoryId: string; name: unknown; briefUrl: unknown; requiresOnTime?: boolean; byTeam?: boolean };

async function checkActivity(ctx: PlanContext, input: ActivityInput, currentCategoryId?: string) {
  const target = await categoryOf(ctx, input.categoryId);
  if (!target) return fail(NOT_HERE.category, "categoryId");
  // A standalone activity's item holds only that activity.
  if (target.kind === "single" && input.categoryId !== currentCategoryId) {
    return fail("Esa es una actividad suelta; elige un grupo de actividades.", "categoryId");
  }
  const name = parseName(input.name, "El nombre de la actividad");
  if (!name.ok) return onField("name")(name);
  const briefUrl = parseBriefUrl(input.briefUrl);
  if (!briefUrl.ok) return onField("briefUrl")(briefUrl);
  return { ok: true as const, name: name.value, briefUrl: briefUrl.value };
}

export async function addActivity(ctx: PlanContext, input: ActivityInput): Promise<Created> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const current = await activityOf(ctx, id);
  if (!current) return fail(NOT_HERE.activity);
  const own = await categoryOf(ctx, current.categoryId);
  // A standalone activity stays in its own item: moving it into a group would leave an empty item behind.
  if (own?.kind === "single") input = { ...input, categoryId: current.categoryId };
  const checked = await checkActivity(ctx, input, current.categoryId);
  if (!checked.ok) return checked;
  const requiresOnTime = input.requiresOnTime ?? true;
  if (current.publishedAt && input.categoryId !== current.categoryId) return fail(PUBLISHED, "categoryId");
  if (current.publishedAt && requiresOnTime !== current.requiresOnTime) return fail(PUBLISHED, "requiresOnTime");
  const byTeam = input.byTeam ?? current.byTeam;
  if (current.publishedAt && byTeam !== current.byTeam) return fail(PUBLISHED, "byTeam");
  await runAll(ctx.db, [
    ctx.db
      .update(activity)
      .set({
        categoryId: input.categoryId,
        name: checked.name,
        briefUrl: checked.briefUrl,
        requiresOnTime,
        byTeam,
      })
      .where(eq(activity.id, id)),
    // Renaming a standalone activity renames its item in the plan.
    ...(own?.kind === "single" ? [ctx.db.update(category).set({ name: checked.name }).where(eq(category.id, current.categoryId))] : []),
  ]);
  return { ok: true };
}

export async function deleteActivity(ctx: PlanContext, id: string): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const found = await activityOf(ctx, id);
  if (!found) return fail(NOT_HERE.activity);
  if (found.publishedAt) return fail("Esta actividad ya está publicada y no se puede borrar.");
  const own = await categoryOf(ctx, found.categoryId);
  if (own?.kind === "single") {
    // Its item in the plan goes with it; after publishing, removing weight is a Plan Change.
    if (own.weight !== 0 && (await anyPublished(ctx))) return fail(PLAN_CHANGE);
    await runAll(ctx.db, [ctx.db.delete(activity).where(eq(activity.id, id)), ctx.db.delete(category).where(eq(category.id, own.id))]);
    return { ok: true };
  }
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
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
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const target = await criterionOf(ctx, id, activityId);
  if (!target) return fail(NOT_HERE.criterion);
  if (target.publishedAt) return fail(PUBLISHED);
  await ctx.db.delete(criterion).where(eq(criterion.id, id));
  return { ok: true };
}

// ---- Plan Changes: reweighting with a reason (CONTEXT.md) ----

type Reweighted = { ok: true } | { ok: false; error: string; field?: string };

async function reweight(
  ctx: PlanContext,
  rows: { id: string; name: string; weight: number }[],
  raw: Record<string, unknown>,
  options: {
    needsReason: boolean;
    reason: unknown;
    authorId: string;
    scope: "plan" | "rubric";
    activity?: { id: string; name: string };
    /** The section's plan revision when the weights were read. */
    readRevision: string | null;
  },
): Promise<Reweighted> {
  const next = new Map<string, number>();
  for (const row of rows) {
    // A row the form left out keeps its weight.
    if (raw[row.id] === undefined) {
      next.set(row.id, row.weight);
      continue;
    }
    const weight = parseWeight(raw[row.id]);
    if (!weight.ok) return { ok: false, error: `${row.name}: ${weight.error}`, field: row.id };
    next.set(row.id, weight.value);
  }
  const total = [...next.values()].reduce((sum, w) => sum + w, 0);
  if (!checkWeights([...next.values()]).complete) {
    return { ok: false, error: `Los pesos suman ${formatPercent(total)}; deben sumar 100 %.` };
  }
  const changes = rows.filter((r) => next.get(r.id) !== r.weight).map((r) => ({ name: r.name, before: r.weight, after: next.get(r.id)! }));
  if (changes.length === 0) return { ok: true };
  const reason = options.needsReason ? parseReason(options.reason) : null;
  if (reason && !reason.ok) return { ok: false, error: reason.error, field: "reason" };
  const table = options.scope === "plan" ? category : criterion;
  // Claim the plan: only the change that sets a new revision over the one it read goes through, so two
  // changes at once never mix weights and History's "before" is what was really replaced.
  const revision = crypto.randomUUID();
  const claimed = sql`exists (select 1 from ${section} where ${section.id} = ${ctx.sectionId} and ${section.planRevision} = ${revision})`;
  const [won] = await runAll(ctx.db, [
    ctx.db
      .update(section)
      .set({ planRevision: revision })
      .where(
        and(
          eq(section.id, ctx.sectionId),
          options.readRevision === null ? isNull(section.planRevision) : eq(section.planRevision, options.readRevision),
          isNull(section.closedAt),
          // The weights must still be the ones this change was computed from.
          ...rows.map((r) =>
            sql`exists (select 1 from ${table} where ${table.id} = ${r.id} and ${table.weight} = ${r.weight})`,
          ),
        ),
      ),
    ...rows
      .filter((r) => next.get(r.id) !== r.weight)
      .map((r) => ctx.db.update(table).set({ weight: next.get(r.id)! }).where(and(eq(table.id, r.id), claimed))),
    // Before anything is published the plan is still a draft: no Plan Change, nothing to record.
    ...(reason?.ok
      ? [
          recordEntryIf(ctx.db, {
            sectionId: ctx.sectionId,
            kind: "plan-change",
            authorId: options.authorId,
            activityId: options.activity?.id ?? null,
            reason: reason.value,
            createdAt: new Date(),
            details: { type: "weights", scope: options.scope, ...(options.activity ? { activity: options.activity.name } : {}), changes },
          }, claimed),
        ]
      : []),
  ]);
  if (won === 0) return { ok: false, error: "Alguien cambió el plan mientras lo editabas. Recarga la página y vuelve a intentarlo." };
  return { ok: true };
}

async function planRevision(ctx: PlanContext) {
  const row = await ctx.db.select({ r: section.planRevision }).from(section).where(eq(section.id, ctx.sectionId)).get();
  return row?.r ?? null;
}

/** Sets every category's weight at once; after publishing it is a Plan Change that needs a reason. */
export async function reweightPlan(ctx: PlanContext, weights: Record<string, unknown>, reason: unknown, authorId: string): Promise<Reweighted> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const rows = await ctx.db
    .select({ id: category.id, name: category.name, weight: category.weight })
    .from(category)
    .where(eq(category.sectionId, ctx.sectionId))
    .orderBy(asc(category.position));
  return reweight(ctx, rows, weights, { needsReason: await anyPublished(ctx), reason, authorId, scope: "plan", readRevision: await planRevision(ctx) });
}

/** Sets every criterion's weight in an activity's rubric at once; once the activity is published it is a Plan Change. */
export async function reweightRubric(
  ctx: PlanContext,
  activityId: string,
  weights: Record<string, unknown>,
  reason: unknown,
  authorId: string,
): Promise<Reweighted> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return fail(CLOSED_ERROR);
  const target = await activityOf(ctx, activityId);
  if (!target) return fail(NOT_HERE.activity);
  const rows = await ctx.db
    .select({ id: criterion.id, name: criterion.name, weight: criterion.weight })
    .from(criterion)
    .where(eq(criterion.activityId, activityId))
    .orderBy(asc(criterion.position));
  const name = await ctx.db.select({ name: activity.name }).from(activity).where(eq(activity.id, activityId)).get();
  return reweight(ctx, rows, weights, {
    needsReason: target.publishedAt !== null,
    reason,
    authorId,
    scope: "rubric",
    activity: { id: activityId, name: name?.name ?? "" },
    readRevision: await planRevision(ctx),
  });
}
