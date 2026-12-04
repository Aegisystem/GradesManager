import { and, asc, eq, isNull } from "drizzle-orm";

import { runAll } from "~/db/batch";
import { enrollment, team, teamMember } from "~/db/schema";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { assertCan } from "./forbidden";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Teams (CONTEXT.md): the teacher groups students. A team grade is copied to
 * members when it is entered, so membership changes never change grades
 * already entered.
 */

type Done = { ok: true } | { ok: false; error: string; field?: string };

async function authorize(ctx: PlanContext) {
  assertCan(ctx.actor, "manageSection", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
}

/** Teams with their members, and the active students in roster order with their team. */
export async function listTeams(ctx: PlanContext) {
  // Only the teacher manages teams; teaching assistants see them in the grid of an assigned team activity.
  await authorize(ctx);
  const [teams, students] = await Promise.all([
    ctx.db.select({ id: team.id, name: team.name }).from(team).where(eq(team.sectionId, ctx.sectionId)).orderBy(asc(team.createdAt)),
    ctx.db
      .select({ id: enrollment.id, code: enrollment.studentCode, name: enrollment.name, teamId: teamMember.teamId })
      .from(enrollment)
      .leftJoin(teamMember, eq(teamMember.enrollmentId, enrollment.id))
      .where(and(eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
      .orderBy(asc(enrollment.position)),
  ]);
  return { teams: teams.map((t) => ({ ...t, members: students.filter((s) => s.teamId === t.id) })), students };
}

export async function createTeam(ctx: PlanContext, rawName: unknown): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const name = typeof rawName === "string" ? rawName.replace(/\s+/g, " ").trim() : "";
  if (name.length === 0 || name.length > 60) return { ok: false, error: "Ponle un nombre al equipo (máximo 60 caracteres).", field: "name" };
  await ctx.db.insert(team).values({ id: crypto.randomUUID(), sectionId: ctx.sectionId, name, createdAt: new Date() });
  return { ok: true };
}

/** Moves a student to a team, or out of every team with `teamId` null. Grades already entered stay. */
export async function setTeam(ctx: PlanContext, enrollmentId: string, teamId: string | null): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const student = await ctx.db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.id, enrollmentId), eq(enrollment.sectionId, ctx.sectionId)))
    .get();
  if (!student) return { ok: false, error: "Ese estudiante no está en este grupo." };
  if (teamId) {
    const own = await ctx.db.select({ id: team.id }).from(team).where(and(eq(team.id, teamId), eq(team.sectionId, ctx.sectionId))).get();
    if (!own) return { ok: false, error: "Ese equipo no es de este grupo." };
  }
  await runAll(ctx.db, [
    ctx.db.delete(teamMember).where(eq(teamMember.enrollmentId, enrollmentId)),
    ...(teamId ? [ctx.db.insert(teamMember).values({ teamId, enrollmentId })] : []),
  ]);
  return { ok: true };
}

/** Removes an empty team. */
export async function deleteTeam(ctx: PlanContext, teamId: string): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const active = await ctx.db
    .select({ id: teamMember.enrollmentId })
    .from(teamMember)
    .innerJoin(enrollment, eq(enrollment.id, teamMember.enrollmentId))
    .where(and(eq(teamMember.teamId, teamId), isNull(enrollment.withdrawnAt)))
    .get();
  if (active) return { ok: false, error: "Saca primero a sus integrantes." };
  // Withdrawn members' memberships go with the team (cascade); their grades stay.
  await ctx.db.delete(team).where(and(eq(team.id, teamId), eq(team.sectionId, ctx.sectionId)));
  return { ok: true };
}
