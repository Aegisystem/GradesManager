import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";

import { runAll } from "~/db/batch";
import { classSession, section, term } from "~/db/schema";
import { classDates } from "~/lib/attendance/holidays";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { assertCan } from "./forbidden";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Schedule and Sessions (CONTEXT.md). Sessions are generated from the
 * schedule between the term's dates, skipping Colombian holidays. A session
 * with attendance taken is never touched by a schedule change.
 */

type Done = { ok: true } | { ok: false; error: string; field?: string };

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });
/** Today's date in Colombia, as YYYY-MM-DD. */
export const todayInColombia = () => DAY.format(new Date());

async function manage(ctx: PlanContext) {
  assertCan(ctx.actor, "manageSection", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
}

async function termOf(ctx: PlanContext) {
  return ctx.db
    .select({ startsOn: term.startsOn, endsOn: term.endsOn, schedule: section.schedule })
    .from(section)
    .innerJoin(term, eq(term.id, section.termId))
    .where(eq(section.id, ctx.sectionId))
    .get();
}

/** The schedule and every session, for the teacher and teaching assistants (who take attendance). */
export async function getSessions(ctx: PlanContext) {
  const role = await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId);
  assertCan(ctx.actor, "takeAttendance", { role });
  const [info, sessions] = await Promise.all([
    termOf(ctx),
    ctx.db
      .select({ id: classSession.id, date: classSession.date, kind: classSession.kind, cancelledAt: classSession.cancelledAt, takenAt: classSession.takenAt })
      .from(classSession)
      .where(eq(classSession.sectionId, ctx.sectionId))
      .orderBy(asc(classSession.date)),
  ]);
  return {
    startsOn: info?.startsOn ?? "",
    endsOn: info?.endsOn ?? "",
    schedule: info?.schedule ?? [],
    sessions: sessions.map((s) => ({ id: s.id, date: s.date, kind: s.kind, cancelled: s.cancelledAt !== null, taken: s.takenAt !== null })),
    planned: sessions.filter((s) => s.cancelledAt === null).length,
  };
}

function parseWeekdays(raw: unknown[]): number[] | null {
  const days = [...new Set(raw.map((d) => Number(d)))].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
  return days.length >= 1 && days.length <= 3 && days.length === raw.length ? days : null;
}

/**
 * Sets the weekdays the section meets and regenerates sessions from today on.
 * Past sessions, sessions with attendance taken and extra sessions stay as they are.
 */
export async function setSchedule(ctx: PlanContext, raw: unknown[], today = todayInColombia()): Promise<Done> {
  await manage(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const weekdays = parseWeekdays(raw);
  if (!weekdays) return { ok: false, error: "Elige de 1 a 3 días de clase.", field: "weekdays" };
  const info = await termOf(ctx);
  if (!info) return { ok: false, error: "No encontramos el periodo del grupo." };

  const kept = await ctx.db
    .select({ date: classSession.date })
    .from(classSession)
    .where(eq(classSession.sectionId, ctx.sectionId));
  const replaceable = await ctx.db
    .select({ id: classSession.id, date: classSession.date })
    .from(classSession)
    .where(
      and(eq(classSession.sectionId, ctx.sectionId), gte(classSession.date, today), eq(classSession.kind, "planned"), isNull(classSession.takenAt)),
    );
  const replaced = new Set(replaceable.map((s) => s.date));
  const remaining = new Set(kept.map((s) => s.date).filter((d) => !replaced.has(d)));
  const from = today > info.startsOn ? today : info.startsOn;
  const now = new Date();
  const fresh = classDates(from, info.endsOn, weekdays)
    .filter((d) => !remaining.has(d))
    .map((date) => ({ id: crypto.randomUUID(), sectionId: ctx.sectionId, date, kind: "planned" as const, createdAt: now }));

  const ids = replaceable.map((s) => s.id);
  const statements = [ctx.db.update(section).set({ schedule: weekdays }).where(eq(section.id, ctx.sectionId))];
  for (let i = 0; i < ids.length; i += 90) statements.push(ctx.db.delete(classSession).where(inArray(classSession.id, ids.slice(i, i + 90))) as never);
  // 5 columns per row, within D1's 100 bound parameters.
  for (let i = 0; i < fresh.length; i += 19) statements.push(ctx.db.insert(classSession).values(fresh.slice(i, i + 19)) as never);
  await runAll(ctx.db, statements);
  return { ok: true };
}

export async function setSessionCancelled(ctx: PlanContext, sessionId: string, cancelled: boolean): Promise<Done> {
  await manage(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const found = await ctx.db
    .select({ takenAt: classSession.takenAt })
    .from(classSession)
    .where(and(eq(classSession.id, sessionId), eq(classSession.sectionId, ctx.sectionId)))
    .get();
  if (!found) return { ok: false, error: "Esa sesión no es de este grupo." };
  if (cancelled && found.takenAt) return { ok: false, error: "Esa sesión ya tiene asistencia tomada y no se puede cancelar." };
  await ctx.db
    .update(classSession)
    .set({ cancelledAt: cancelled ? new Date() : null })
    .where(eq(classSession.id, sessionId));
  return { ok: true };
}

export async function addExtraSession(ctx: PlanContext, rawDate: unknown): Promise<Done> {
  await manage(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const date = typeof rawDate === "string" ? rawDate.trim() : "";
  const info = await termOf(ctx);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !info || date < info.startsOn || date > info.endsOn) {
    return { ok: false, error: "Elige una fecha dentro del periodo.", field: "date" };
  }
  const existing = await ctx.db
    .select({ id: classSession.id, cancelledAt: classSession.cancelledAt })
    .from(classSession)
    .where(and(eq(classSession.sectionId, ctx.sectionId), eq(classSession.date, date)))
    .get();
  if (existing && !existing.cancelledAt) return { ok: false, error: "Ya hay una sesión ese día.", field: "date" };
  if (existing) {
    await ctx.db.update(classSession).set({ cancelledAt: null }).where(eq(classSession.id, existing.id));
    return { ok: true };
  }
  await ctx.db.insert(classSession).values({ id: crypto.randomUUID(), sectionId: ctx.sectionId, date, kind: "extra", createdAt: new Date() });
  return { ok: true };
}
