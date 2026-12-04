import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { activity, activityMark, criterion, criterionGrade, enrollment, team, teamMember } from "~/db/schema";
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
  | { state: "graded"; fixed: string; reason?: "late" | "not-submitted" };

const FEEDBACK_MAX = 2000;

export { PUBLISHED_ROW_ERROR };

const BACK_TO_PENDING = "Una nota publicada no puede volver a Pendiente. Pon un valor o marca «No entregó».";
const CHANGED_MEANWHILE = "Alguien cambió esta nota mientras la editabas. Recarga la página y vuelve a intentarlo.";

async function loadActivity(ctx: GradingContext, activityId: string) {
  const found = await ctx.db
    .select({ id: activity.id, name: activity.name, requiresOnTime: activity.requiresOnTime, byTeam: activity.byTeam, publishedAt: activity.publishedAt })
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
  mark: { late: boolean; notSubmitted: boolean },
  requiresOnTime: boolean,
): RowGrade {
  const result = activityGrade({ criteria, values, late: mark.late, notSubmitted: mark.notSubmitted, requiresOnTime });
  if (result.state === "pending") return { state: "pending" };
  const fixed = result.grade.toFixed(2);
  return result.reason ? { state: "graded", fixed, reason: result.reason } : { state: "graded", fixed };
}

/** Every active student's row on one activity, in roster order. Callers check access first. */
export async function readRows(
  db: Db,
  sectionId: string,
  act: { id: string; requiresOnTime: boolean; criteria: CriterionSpec[] },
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
    const flags = { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false };
    return {
      enrollmentId: s.id,
      code: s.code,
      name: s.name,
      values,
      ...flags,
      feedback: mark?.feedback ?? "",
      /** On a team activity: this member was graded on their own (an Override). */
      override: mark?.override ?? false,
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
  feedback: string;
  /** Required to change a published grade (an Amendment). */
  reason?: string;
  /** Set when a team grade is being copied to this member; otherwise a save on a team activity is an Override. */
  fromTeam?: boolean;
};

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

type Mark = { late: boolean; notSubmitted: boolean; feedback: string | null };

/** The row as History records it: names and shown values, so the entry reads right later. */
function snapshot(
  act: { requiresOnTime: boolean; criteria: (CriterionSpec & { name: string })[] },
  values: Record<string, number | null>,
  mark: Mark | undefined,
): GradeSnapshot {
  const grade = rowGrade(act.criteria, values, { late: mark?.late ?? false, notSubmitted: mark?.notSubmitted ?? false }, act.requiresOnTime);
  return {
    grade: grade.state === "graded" ? grade.fixed : null,
    ...(grade.state === "graded" && grade.reason ? { reason: grade.reason } : {}),
    criteria: act.criteria.map((c) => ({ name: c.name, value: valueInput(values[c.id] ?? null) })),
    feedback: mark?.feedback ?? "",
  };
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
  const student = await ctx.db
    .select({ id: enrollment.id, name: enrollment.name })
    .from(enrollment)
    .where(and(eq(enrollment.id, enrollmentId), eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
    .get();
  if (!student) return { ok: false, errors: { row: "Ese estudiante no está en la lista de clase de este grupo." } };

  const byId = new Map(act.criteria.map((c) => [c.id, c]));
  const errors: Record<string, string> = {};
  const parsed = new Map<string, number | null>();
  // Not Submitted makes the grade 0 without touching the criteria, so removing the mark brings them back.
  for (const [criterionId, raw] of input.notSubmitted ? [] : Object.entries(input.values)) {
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
  // On a team activity, a member graded on their own keeps that grade when the team is graded again.
  const override = act.byTeam && !input.fromTeam;

  // The row as it stands, to tell a first grade from an Amendment and to record both sides in History.
  const [stored, storedMark] = await Promise.all([
    ctx.db
      .select({ criterionId: criterionGrade.criterionId, value: criterionGrade.value })
      .from(criterionGrade)
      .innerJoin(criterion, eq(criterion.id, criterionGrade.criterionId))
      .where(and(eq(criterion.activityId, activityId), eq(criterionGrade.enrollmentId, enrollmentId))),
    ctx.db
      .select({ late: activityMark.late, notSubmitted: activityMark.notSubmitted, feedback: activityMark.feedback, revision: activityMark.revision })
      .from(activityMark)
      .where(and(eq(activityMark.activityId, activityId), eq(activityMark.enrollmentId, enrollmentId)))
      .get(),
  ]);
  const beforeValues: Record<string, number | null> = Object.fromEntries(
    act.criteria.map((c) => [c.id, stored.find((g) => g.criterionId === c.id)?.value ?? null]),
  );
  const afterValues = { ...beforeValues, ...Object.fromEntries(parsed) };
  const before = snapshot(act, beforeValues, storedMark);
  const after = snapshot(act, afterValues, { late, notSubmitted: input.notSubmitted, feedback: feedback || null });

  const now = new Date();
  const revision = crypto.randomUUID();
  const toSet = [...parsed].filter(([, v]) => v !== null) as [string, number][];
  const toClear = [...parsed].filter(([, v]) => v === null).map(([id]) => id);
  const entry = { sectionId: ctx.sectionId, authorId: graderId, enrollmentId, activityId, createdAt: now };
  const details = (b: GradeSnapshot | null) => ({ type: "grade" as const, activity: act.name, student: student.name, before: b, after });

  const writeRow = (guard?: SQL) => {
    const claimed = sql`exists (
      select 1 from ${activityMark}
      where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId}
        and ${activityMark.revision} = ${revision}
    )`;
    return [
      ctx.db
        .insert(activityMark)
        .select(
          // Columns in table order: activity, enrollment, late, not submitted, feedback, override, revision, author, time.
          sql`select ${activityId}, ${enrollmentId}, ${late ? 1 : 0}, ${input.notSubmitted ? 1 : 0}, ${feedback || null}, ${override ? 1 : 0}, ${revision}, ${graderId}, ${now.getTime()} where ${guard ?? sql`1`}`,
        )
        .onConflictDoUpdate({
          target: [activityMark.activityId, activityMark.enrollmentId],
          set: { late, notSubmitted: input.notSubmitted, feedback: feedback || null, override, revision, updatedBy: graderId, updatedAt: now },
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
        ? [
            ctx.db
              .delete(criterionGrade)
              .where(and(eq(criterionGrade.enrollmentId, enrollmentId), inArray(criterionGrade.criterionId, toClear), claimed)),
          ]
        : []),
    ] as const;
  };

  if (act.publishedAt && before.grade !== null) {
    // A change to a published grade is an Amendment: it needs a reason and goes to History with both sides,
    // in the same batch. An identical save (marks included) changes nothing and records nothing.
    const state = (snap: GradeSnapshot, m: { late: boolean; notSubmitted: boolean } | undefined) =>
      JSON.stringify([snap, m?.late ?? false, m?.notSubmitted ?? false]);
    if (state(before, storedMark) === state(after, { late, notSubmitted: input.notSubmitted })) return { ok: true };
    // A published grade never goes back to Pending: that would reopen it to regrading without a reason.
    if (after.grade === null) return { ok: false, errors: { row: BACK_TO_PENDING } };
    const reason = parseReason(input.reason);
    if (!reason.ok) return { ok: false, errors: { reason: reason.error } };
    // Only if the row is still as it was read: two amendments at once must not overwrite each other, and
    // History's "before" must be the value really replaced.
    const unchanged = storedMark
      ? storedMark.revision === null
        ? sql`exists (select 1 from ${activityMark} where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId} and ${activityMark.revision} is null)`
        : sql`exists (select 1 from ${activityMark} where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId} and ${activityMark.revision} = ${storedMark.revision})`
      : sql`not exists (select 1 from ${activityMark} where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId})`;
    const claimed = sql`exists (select 1 from ${activityMark} where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId} and ${activityMark.revision} = ${revision})`;
    const [changed] = await runAll(ctx.db, [
      ...writeRow(unchanged),
      recordEntryIf(ctx.db, { ...entry, kind: "amendment", reason: reason.value, details: details(before) }, claimed),
    ]);
    if (changed === 0) return { ok: false, errors: { row: CHANGED_MEANWHILE } };
    return { ok: true };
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
        where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId}
          and (${activityMark.notSubmitted} = 1 or (${activityMark.late} = 1 and ${activity.requiresOnTime} = 1))
      )
    )
  )`;
  const firstGradeAfterPublishing = sql`exists (
    select 1 from ${activity} where ${activity.id} = ${activityId} and ${activity.publishedAt} is not null
  ) and exists (
    select 1 from ${activityMark}
    where ${activityMark.activityId} = ${activityId} and ${activityMark.enrollmentId} = ${enrollmentId}
      and ${activityMark.revision} = ${revision}
  )`;
  const changes = await runAll(ctx.db, [
    ...writeRow(writable),
    // History records the first grade after publishing (ADR 0003), even when the publish landed mid-save.
    ...(after.grade !== null
      ? [recordEntryIf(ctx.db, { ...entry, kind: "first-grade", details: details(null) }, firstGradeAfterPublishing)]
      : []),
  ]);
  if (changes[0] === 0) return { ok: false, errors: { row: PUBLISHED_ROW_ERROR } };
  return { ok: true };
}

/**
 * Grades a whole Team at once: the values are copied to every current member
 * at grading time, except members with an Override. Moving a student to
 * another team later never changes grades already entered.
 */
export async function saveTeamRow(
  ctx: GradingContext,
  activityId: string,
  teamId: string,
  input: RowInput,
  graderId: string,
): Promise<{ ok: true; skipped: string[] } | { ok: false; errors: Record<string, string> }> {
  const act = await loadActivity(ctx, activityId);
  if (!act.byTeam) return { ok: false, errors: { row: "Esta actividad no se califica por equipos." } };
  const members = await ctx.db
    .select({ id: enrollment.id, name: enrollment.name, override: activityMark.override })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .innerJoin(enrollment, eq(enrollment.id, teamMember.enrollmentId))
    .leftJoin(activityMark, and(eq(activityMark.enrollmentId, enrollment.id), eq(activityMark.activityId, activityId)))
    .where(and(eq(team.id, teamId), eq(team.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
    .orderBy(asc(enrollment.position));
  if (members.length === 0) return { ok: false, errors: { row: "Este equipo no tiene integrantes." } };
  const skipped: string[] = [];
  for (const m of members) {
    if (m.override) {
      skipped.push(m.name);
      continue;
    }
    const result = await saveGradeRow(ctx, activityId, m.id, { ...input, fromTeam: true }, graderId);
    if (!result.ok) return { ok: false, errors: result.errors };
  }
  return { ok: true, skipped };
}

/** Puts a member back on the team grade: the next team save overwrites their row again. */
export async function clearOverride(ctx: GradingContext, activityId: string, enrollmentId: string) {
  await loadActivity(ctx, activityId);
  await ctx.db
    .update(activityMark)
    .set({ override: false })
    .where(and(eq(activityMark.activityId, activityId), eq(activityMark.enrollmentId, enrollmentId)));
  return { ok: true as const };
}
