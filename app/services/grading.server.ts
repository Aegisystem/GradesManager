import { and, asc, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { activity, activityMark, category, criterion, criterionGrade, enrollment, section, team, teamMember } from "~/db/schema";
import { activityGrade, type CriterionSpec } from "~/lib/grades/activity-grade";
import { parseCriterionValue, valueInput } from "~/lib/grades/grade-input";
import { PUBLISHED_ROW_ERROR } from "~/lib/grades/messages";
import { can } from "~/lib/permissions";
import { parseReason } from "~/lib/reason";
import { assertCan, Forbidden } from "./forbidden";
import { isAssigned } from "./assistants.server";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { recordEntryIf, type GradeSnapshot } from "./history.server";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Grading one activity: the sheet of students × criteria and saving a
 * student's row. Grade math comes from the pure engine (ADR 0001, 0003).
 */
export type GradingContext = PlanContext;

export type RowGrade =
  | { state: "pending" }
  | { state: "exempt" }
  | { state: "graded"; fixed: string; reason?: "late" | "not-submitted" };

const FEEDBACK_MAX = 2000;

export { PUBLISHED_ROW_ERROR };

const BACK_TO_PENDING = "Una nota publicada no puede volver a Pendiente. Pon un valor o marca «No entregó».";
const CHANGED_MEANWHILE = "Alguien cambió esta nota mientras la editabas. Recarga la página y vuelve a intentarlo.";
const EXEMPT_SINGLE = "Solo una actividad de un grupo puede quedar por fuera del promedio.";
const EXEMPT_LAST = "Al menos una actividad del grupo debe contar para el promedio de este estudiante.";

async function loadActivity(ctx: GradingContext, activityId: string) {
  const found = await ctx.db
    .select({
      id: activity.id,
      name: activity.name,
      categoryId: activity.categoryId,
      requiresOnTime: activity.requiresOnTime,
      byTeam: activity.byTeam,
      publishedAt: activity.publishedAt,
      // Only an activity in a group can be Exempt for a student.
      inGroup: sql<boolean>`(select ${category.kind} = 'group' from ${category} where ${category.id} = ${activity.categoryId})`.mapWith(Boolean),
    })
    .from(activity)
    .where(and(eq(activity.id, activityId), eq(activity.sectionId, ctx.sectionId)))
    .get();
  if (!found) throw new Forbidden("gradeActivity");
  const role = await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId);
  // A teaching assistant grades only the activities assigned to them, and only before publishing.
  const assignedToActivity = role === "teachingAssistant" && (await isAssigned(ctx.db, ctx.person.email, ctx.sectionId, activityId));
  assertCan(ctx.actor, "gradeActivity", { role, assignedToActivity, published: found.publishedAt !== null });
  const criteria = await criteriaOf(ctx.db, activityId);
  return {
    ...found,
    criteria,
    mayPublish: can(ctx.actor, "publishGrades", { role }),
    mayEditPlan: can(ctx.actor, "editEvaluationPlan", { role }),
  };
}

/** An activity's rubric in order. Callers check access first. */
export function criteriaOf(db: Db, activityId: string): Promise<(CriterionSpec & { name: string })[]> {
  return db
    .select({ id: criterion.id, name: criterion.name, weight: criterion.weight, kind: criterion.kind, maxPoints: criterion.maxPoints })
    .from(criterion)
    .where(eq(criterion.activityId, activityId))
    .orderBy(asc(criterion.position));
}

/** One student's grade on one activity, as shown everywhere (the teacher's sheet and the student's view). */
export function rowGrade(
  criteria: CriterionSpec[],
  values: Record<string, number | null>,
  mark: { late: boolean; notSubmitted: boolean; exempt?: boolean },
  requiresOnTime: boolean,
): RowGrade {
  const result = activityGrade({ criteria, values, late: mark.late, notSubmitted: mark.notSubmitted, exempt: mark.exempt, requiresOnTime });
  if (result.state === "pending" || result.state === "exempt") return { state: result.state };
  const fixed = result.grade.toFixed(2);
  return result.reason ? { state: "graded", fixed, reason: result.reason } : { state: "graded", fixed };
}

/** Every active student's row on one activity, in roster order. Callers check access first. */
export async function readRows(
  db: Db,
  sectionId: string,
  act: { id: string; requiresOnTime: boolean; byTeam?: boolean; criteria: CriterionSpec[] },
) {
  const [students, grades, marks] = await Promise.all([
    db
      .select({ id: enrollment.id, code: enrollment.studentCode, name: enrollment.name })
      .from(enrollment)
      .where(and(eq(enrollment.sectionId, sectionId), isNull(enrollment.withdrawnAt)))
      .orderBy(asc(enrollment.position)),
    db
      .select({ enrollmentId: criterionGrade.enrollmentId, criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .where(eq(criterion.activityId, act.id)),
    db.select().from(activityMark).where(eq(activityMark.activityId, act.id)),
  ]);

  return students.map((s) => {
    const values: Record<string, number | null> = Object.fromEntries(act.criteria.map((c) => [c.id, null]));
    for (const g of grades) if (g.enrollmentId === s.id) values[g.criterionId] = g.value;
    const mark = marks.find((m) => m.enrollmentId === s.id);
    const flags = { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false, exempt: mark?.exempt ?? false };
    return {
      enrollmentId: s.id,
      code: s.code,
      name: s.name,
      values,
      ...flags,
      feedback: mark?.feedback ?? "",
      /** On a team activity: this member was graded on their own (an Override). */
      override: (act.byTeam ?? false) && (mark?.override ?? false),
      grade: rowGrade(act.criteria, values, flags, act.requiresOnTime),
    };
  });
}

export async function getGradingSheet(ctx: GradingContext, activityId: string) {
  const act = await loadActivity(ctx, activityId);
  const [rows, closed, teamRows] = await Promise.all([
    readRows(ctx.db, ctx.sectionId, act),
    isClosed(ctx.db, ctx.sectionId),
    act.byTeam
      ? ctx.db
          .select({ id: team.id, name: team.name, enrollmentId: teamMember.enrollmentId })
          .from(team)
          .leftJoin(teamMember, eq(teamMember.teamId, team.id))
          .where(eq(team.sectionId, ctx.sectionId))
          .orderBy(asc(team.createdAt))
      : Promise.resolve([]),
  ]);
  const teams = [...new Map(teamRows.map((t) => [t.id, { id: t.id, name: t.name }])).values()].map((t) => ({
    ...t,
    memberIds: teamRows.filter((r) => r.id === t.id && r.enrollmentId).map((r) => r.enrollmentId as string),
  }));
  return {
    /** A closed section is read-only. */
    closed,
    /** On a team activity, every team with its members' enrollment ids. */
    teams,
    activity: {
      id: act.id,
      name: act.name,
      requiresOnTime: act.requiresOnTime,
      byTeam: act.byTeam,
      // Only an activity in a group can be Exempt («No cuenta») for a student.
      inGroup: act.inGroup,
      published: act.publishedAt !== null,
      criteria: act.criteria,
    },
    /** Whether this person may publish (teachers and admins; never teaching assistants). */
    mayPublish: act.mayPublish,
    /** Teaching assistants cannot open the plan, so their way back is home. */
    mayEditPlan: act.mayEditPlan,
    rows,
  };
}

export type RowInput = {
  /** Raw cell text per criterion id; missing ids are left as they are. */
  values: Record<string, string>;
  late: boolean;
  notSubmitted: boolean;
  /** Exempt («No cuenta»): the activity leaves this student's group average. Only in a group. */
  exempt?: boolean;
  feedback: string;
  /** Required to change a published grade (an Amendment). */
  reason?: string;
  /** Set when a team grade is being copied to this member; otherwise a save on a team activity is an Override. */
  fromTeam?: boolean;
};

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

type Mark = { late: boolean; notSubmitted: boolean; exempt: boolean; feedback: string | null };

/** The row as History records it: names and shown values, so the entry reads right later. */
function snapshot(
  act: { requiresOnTime: boolean; criteria: (CriterionSpec & { name: string })[] },
  values: Record<string, number | null>,
  mark: Mark | undefined,
): GradeSnapshot {
  const grade = rowGrade(
    act.criteria,
    values,
    { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false, exempt: mark?.exempt ?? false },
    act.requiresOnTime,
  );
  return {
    grade: grade.state === "graded" ? grade.fixed : null,
    ...(grade.state === "graded" && grade.reason ? { reason: grade.reason } : {}),
    ...(grade.state === "exempt" ? { exempt: true } : {}),
    criteria: act.criteria.map((c) => ({ name: c.name, value: valueInput(values[c.id] ?? null) })),
    feedback: mark?.feedback ?? "",
  };
}

type StoredMark = {
  late: boolean;
  notSubmitted: boolean;
  exempt: boolean;
  feedback: string | null;
  revision: string | null;
  override: boolean;
};
type Activity = Awaited<ReturnType<typeof loadActivity>>;
type Prepared =
  | { ok: false; errors: Record<string, string> }
  | { ok: true; noop: true }
  | { ok: true; noop?: false; statements: { run: () => unknown }[]; refused: string };

/**
 * Everything one row's save will write, as batch statements, without running
 * them. The first statement is the guarded mark write: when it changes no row,
 * nothing else in the row is written either, and `refused` says why.
 */
function prepareRow(
  ctx: GradingContext,
  act: Activity,
  student: { id: string; name: string },
  storedValues: ReadonlyMap<string, number>,
  storedMark: StoredMark | undefined,
  input: RowInput,
  graderId: string,
  /** How many other activities of the group already do not count for this student. */
  othersExempt: { others: number; exempt: number },
): Prepared {
  const activityId = act.id;
  const enrollmentId = student.id;
  const byId = new Map(act.criteria.map((c) => [c.id, c]));
  const errors: Record<string, string> = {};
  const parsed = new Map<string, number | null>();
  // Not Submitted and Exempt leave the criteria untouched, so removing the mark brings them back.
  for (const [criterionId, raw] of input.notSubmitted || input.exempt ? [] : Object.entries(input.values)) {
    const spec = byId.get(criterionId);
    if (!spec) {
      errors.row = "Llegó una nota para un criterio que no es de esta actividad.";
      continue;
    }
    const value = parseCriterionValue(raw, spec);
    if (value.ok) parsed.set(criterionId, value.value);
    else errors[criterionId] = value.error;
  }
  const feedback = input.feedback.length > FEEDBACK_MAX * 2 ? input.feedback : input.feedback.trim();
  if (feedback.length > FEEDBACK_MAX) errors.feedback = `La observación puede tener máximo ${FEEDBACK_MAX} caracteres.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // Late only matters on activities that require on-time delivery.
  const late = act.requiresOnTime && input.late;
  const exempt = input.exempt ?? false;
  if (exempt && !(storedMark?.exempt ?? false)) {
    if (!act.inGroup) return { ok: false, errors: { row: EXEMPT_SINGLE } };
    if (othersExempt.others - othersExempt.exempt < 1) return { ok: false, errors: { row: EXEMPT_LAST } };
  }

  const beforeValues: Record<string, number | null> = Object.fromEntries(act.criteria.map((c) => [c.id, storedValues.get(c.id) ?? null]));
  const afterValues = { ...beforeValues, ...Object.fromEntries(parsed) };
  const before = snapshot(act, beforeValues, storedMark);
  const after = snapshot(act, afterValues, { late, notSubmitted: input.notSubmitted, exempt, feedback: feedback || null });
  // On a team activity, a member's own grade (different criteria or marks from what the team gave them) is an
  // Override, which later team grades leave alone. Feedback is always personal and never makes one.
  const gradeChanged =
    act.criteria.some((c) => afterValues[c.id] !== beforeValues[c.id]) ||
    late !== (storedMark?.late ?? false) ||
    input.notSubmitted !== (storedMark?.notSubmitted ?? false) ||
    exempt !== (storedMark?.exempt ?? false);
  const override = act.byTeam && !input.fromTeam ? (storedMark?.override ?? false) || gradeChanged : false;

  const now = new Date();
  const revision = crypto.randomUUID();
  const toSet = [...parsed].filter(([, v]) => v !== null) as [string, number][];
  const toClear = [...parsed].filter(([, v]) => v === null).map(([id]) => id);
  const entry = { sectionId: ctx.sectionId, authorId: graderId, enrollmentId, activityId, createdAt: now };
  const details = (b: GradeSnapshot | null) => ({ type: "grade" as const, activity: act.name, student: student.name, before: b, after });
  const mine = sql`${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId}`;
  const claimed = sql`exists (select 1 from ${activityMark} where ${mine} and ${activityMark.revision} = ${revision})`;
  // A closed section rejects every write, checked inside the batch so a close that lands mid-save wins.
  const open = sql`not exists (select 1 from ${section} where ${section.id} = ${ctx.sectionId} and ${section.closedAt} is not null)`;

  const writeRow = (guard: SQL) => [
    ctx.db
      .insert(activityMark)
      .select(
        // Columns in table order: activity, enrollment, late, not submitted, feedback, override, revision, author, time, exempt.
        sql`select ${activityId}, ${enrollmentId}, ${late ? 1 : 0}, ${input.notSubmitted ? 1 : 0}, ${feedback || null}, ${override ? 1 : 0}, ${revision}, ${graderId}, ${now.getTime()}, ${exempt ? 1 : 0} where ${guard} and ${open}`,
      )
      .onConflictDoUpdate({
        target: [activityMark.activityId, activityMark.enrollmentId],
        set: { late, notSubmitted: input.notSubmitted, exempt, feedback: feedback || null, override, revision, updatedBy: graderId, updatedAt: now },
      }),
    // The criteria follow only if this save's revision is the one on the mark: the whole row or none of it.
    ...toSet.map(([criterionId, value]) =>
      ctx.db
        .insert(criterionGrade)
        .select(sql`select ${enrollmentId}, ${criterionId}, ${value}, ${graderId}, ${now.getTime()} where ${claimed}`)
        .onConflictDoUpdate({
          target: [criterionGrade.enrollmentId, criterionGrade.criterionId],
          set: { value, gradedBy: graderId, updatedAt: now },
        }),
    ),
    ...(toClear.length > 0
      ? [ctx.db.delete(criterionGrade).where(and(eq(criterionGrade.enrollmentId, enrollmentId), inArray(criterionGrade.criterionId, toClear), claimed))]
      : []),
  ];

  // An Exempt row was decided, like a grade: once published, changing it is an Amendment too.
  if (act.publishedAt && (before.grade !== null || before.exempt)) {
    // A change to a published grade is an Amendment: it needs a reason and goes to History with both sides,
    // in the same batch. An identical save (marks included) changes nothing and records nothing.
    const state = (snap: GradeSnapshot, m: { late: boolean; notSubmitted: boolean } | undefined) =>
      JSON.stringify([snap, m?.late ?? false, m?.notSubmitted ?? false]);
    if (state(before, storedMark) === state(after, { late, notSubmitted: input.notSubmitted })) return { ok: true, noop: true };
    // A published grade never goes back to Pending: that would reopen it to regrading without a reason.
    if (after.grade === null && !after.exempt) return { ok: false, errors: { row: BACK_TO_PENDING } };
    const reason = parseReason(input.reason);
    if (!reason.ok) return { ok: false, errors: { reason: reason.error } };
    // Only if the row is still as it was read: two amendments at once must not overwrite each other, and
    // History's "before" must be the value really replaced.
    const unchanged = storedMark
      ? storedMark.revision === null
        ? sql`exists (select 1 from ${activityMark} where ${mine} and ${activityMark.revision} is null)`
        : sql`exists (select 1 from ${activityMark} where ${mine} and ${activityMark.revision} = ${storedMark.revision})`
      : sql`not exists (select 1 from ${activityMark} where ${mine})`;
    return {
      ok: true,
      statements: [...writeRow(unchanged), recordEntryIf(ctx.db, { ...entry, kind: "amendment", reason: reason.value, details: details(before) }, claimed)],
      refused: CHANGED_MEANWHILE,
    };
  }

  // Otherwise the row may be written while the activity is unpublished, or while this student is still Pending:
  // their first grade after publishing is not an Amendment (ADR 0003). The check runs inside the batch, so a
  // publish or another save that lands between reading and writing cannot be overtaken.
  const writable = sql`(
    exists (select 1 from ${activity} where ${activity.id} = ${activityId} and ${activity.publishedAt} is null)
    or (
      not exists (
        select 1 from ${criterionGrade} inner join ${criterion} on ${criterion.id} = ${criterionGrade.criterionId}
        where ${criterion.activityId} = ${activityId} and ${criterionGrade.enrollmentId} = ${enrollmentId}
      )
      and not exists (
        select 1 from ${activityMark} inner join ${activity} on ${activity.id} = ${activityMark.activityId}
        where ${mine} and (${activityMark.notSubmitted} = 1 or ${activityMark.exempt} = 1 or (${activityMark.late} = 1 and ${activity.requiresOnTime} = 1))
      )
    )
  )`;
  const firstGradeAfterPublishing = sql`exists (
    select 1 from ${activity} where ${activity.id} = ${activityId} and ${activity.publishedAt} is not null
  ) and ${claimed}`;
  return {
    ok: true,
    statements: [
      ...writeRow(writable),
      // History records the first grade after publishing (ADR 0003), even when the publish landed mid-save.
      ...(after.grade !== null || after.exempt
        ? [recordEntryIf(ctx.db, { ...entry, kind: "first-grade", details: details(null) }, firstGradeAfterPublishing)]
        : []),
    ],
    refused: PUBLISHED_ROW_ERROR,
  };
}

const storedMarkColumns = {
  enrollmentId: activityMark.enrollmentId,
  late: activityMark.late,
  notSubmitted: activityMark.notSubmitted,
  exempt: activityMark.exempt,
  feedback: activityMark.feedback,
  revision: activityMark.revision,
  override: activityMark.override,
};

const NO_SIBLINGS = { others: 0, exempt: 0 };

/** The other activities of this activity's category, and how many of them are Exempt for the student. */
async function exemptSiblings(ctx: GradingContext, act: Activity, enrollmentId: string) {
  const counts = await ctx.db
    .select({
      others: sql<number>`count(*)`.mapWith(Number),
      exempt: sql<number>`coalesce(sum(exists (
        select 1 from ${activityMark}
        where ${activityMark.activityId} = ${activity.id} and ${activityMark.enrollmentId} = ${enrollmentId} and ${activityMark.exempt} = 1
      )), 0)`.mapWith(Number),
    })
    .from(activity)
    .where(and(eq(activity.categoryId, act.categoryId), ne(activity.id, act.id)))
    .get();
  return counts ?? NO_SIBLINGS;
}

export async function saveGradeRow(
  ctx: GradingContext,
  activityId: string,
  enrollmentId: string,
  input: RowInput,
  graderId: string,
): Promise<SaveResult> {
  const act = await loadActivity(ctx, activityId);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, errors: { row: CLOSED_ERROR } };
  const [student, stored, storedMark] = await Promise.all([
    ctx.db
      .select({ id: enrollment.id, name: enrollment.name })
      .from(enrollment)
      .where(and(eq(enrollment.id, enrollmentId), eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
      .get(),
    ctx.db
      .select({ criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .where(and(eq(criterion.activityId, activityId), eq(criterionGrade.enrollmentId, enrollmentId))),
    ctx.db
      .select(storedMarkColumns)
      .from(activityMark)
      .where(and(eq(activityMark.activityId, activityId), eq(activityMark.enrollmentId, enrollmentId)))
      .get(),
  ]);
  if (!student) return { ok: false, errors: { row: "Ese estudiante no está en la lista de clase de este grupo." } };
  // Read only when marking Exempt: the group must keep at least one activity that counts for this student.
  const siblings = input.exempt && !storedMark?.exempt ? await exemptSiblings(ctx, act, enrollmentId) : NO_SIBLINGS;
  const prepared = prepareRow(ctx, act, student, new Map(stored.map((g) => [g.criterionId, g.value])), storedMark, input, graderId, siblings);
  if (!prepared.ok) return prepared;
  if (prepared.noop) return { ok: true };
  const [changed] = await runAll(ctx.db, prepared.statements);
  if (changed === 0) return { ok: false, errors: { row: (await isClosed(ctx.db, ctx.sectionId)) ? CLOSED_ERROR : prepared.refused } };
  return { ok: true };
}

/**
 * Grades a whole Team at once: the values are copied to every current member
 * at grading time, except members with an Override, in one D1 batch. Criteria
 * left blank are left as they are. Moving a student to another team later
 * never changes grades already entered.
 */
export async function saveTeamRow(
  ctx: GradingContext,
  activityId: string,
  teamId: string,
  input: RowInput,
  graderId: string,
): Promise<{ ok: true; skipped: string[]; refused: string[] } | { ok: false; errors: Record<string, string> }> {
  const act = await loadActivity(ctx, activityId);
  if (!act.byTeam) return { ok: false, errors: { row: "Esta actividad no se califica por equipos." } };
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, errors: { row: CLOSED_ERROR } };
  const members = await ctx.db
    .select({ id: enrollment.id, name: enrollment.name })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .innerJoin(enrollment, eq(enrollment.id, teamMember.enrollmentId))
    .where(and(eq(team.id, teamId), eq(team.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
    .orderBy(asc(enrollment.position));
  if (members.length === 0) return { ok: false, errors: { row: "Este equipo no tiene integrantes." } };
  const ids = members.map((m) => m.id).slice(0, 90);
  const [stored, marks] = await Promise.all([
    ctx.db
      .select({ enrollmentId: criterionGrade.enrollmentId, criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .where(and(eq(criterion.activityId, activityId), inArray(criterionGrade.enrollmentId, ids))),
    ctx.db
      .select(storedMarkColumns)
      .from(activityMark)
      .where(and(eq(activityMark.activityId, activityId), inArray(activityMark.enrollmentId, ids))),
  ]);
  // Blank team cells leave each member's criterion as it is.
  const values = Object.fromEntries(Object.entries(input.values).filter(([, v]) => v.trim() !== ""));
  const skipped: string[] = [];
  const batch: { member: string; statements: { run: () => unknown }[]; refused: string }[] = [];
  for (const m of members) {
    const mark = marks.find((x) => x.enrollmentId === m.id);
    if (mark?.override) {
      skipped.push(m.name);
      continue;
    }
    const own = new Map(stored.filter((g) => g.enrollmentId === m.id).map((g) => [g.criterionId, g.value]));
    // Exempt is personal: a team grade keeps each member's own mark.
    const prepared = prepareRow(ctx, act, m, own, mark, { ...input, values, exempt: mark?.exempt ?? false, fromTeam: true }, graderId, NO_SIBLINGS);
    // Nothing is written unless every member's save is valid (a reason, values in range…).
    if (!prepared.ok) {
      const [key, message] = Object.entries(prepared.errors)[0];
      return { ok: false, errors: { [key === "reason" ? "reason" : "row"]: key === "reason" ? message : `${m.name}: ${message}` } };
    }
    if (!prepared.noop) batch.push({ member: m.name, statements: prepared.statements, refused: prepared.refused });
  }
  const changes = await runAll(ctx.db, batch.flatMap((b) => b.statements));
  // Map each member's guarded first statement back to its result: one refused (changed meanwhile) is reported.
  const refused: string[] = [];
  let at = 0;
  for (const b of batch) {
    if (changes[at] === 0) refused.push(b.member);
    at += b.statements.length;
  }
  return { ok: true, skipped, refused };
}

/** Puts a member back on the team grade: the next team save includes them again. Teacher only, never when closed. */
export async function clearOverride(ctx: GradingContext, activityId: string, enrollmentId: string) {
  const act = await loadActivity(ctx, activityId);
  if (!act.mayEditPlan) throw new Forbidden("manageSection");
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false as const, error: CLOSED_ERROR };
  await ctx.db
    .update(activityMark)
    .set({ override: false })
    .where(and(eq(activityMark.activityId, activityId), eq(activityMark.enrollmentId, enrollmentId)));
  return { ok: true as const };
}
