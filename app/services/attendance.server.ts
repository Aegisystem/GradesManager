import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";

import type { Db } from "~/db/client";
import { runAll } from "~/db/batch";
import { absence, classSession, enrollment, section, term } from "~/db/schema";
import { classDates } from "~/lib/attendance/holidays";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { can } from "~/lib/permissions";
import { assertCan, Forbidden } from "./forbidden";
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
      and(
        eq(classSession.sectionId, ctx.sectionId),
        gte(classSession.date, today),
        eq(classSession.kind, "planned"),
        isNull(classSession.takenAt),
        // A cancelled session stays cancelled: the new schedule must not bring it back.
        isNull(classSession.cancelledAt),
      ),
    );
  const replaced = new Set(replaceable.map((s) => s.date));
  const remaining = new Set(kept.map((s) => s.date).filter((d) => !replaced.has(d)));
  // The first schedule covers the whole term; later changes only rewrite what has not happened yet.
  const from = kept.length === 0 || today < info.startsOn ? info.startsOn : today;
  const now = new Date();
  const fresh = classDates(from, info.endsOn, weekdays)
    .filter((d) => !remaining.has(d))
    .map((date) => ({ id: crypto.randomUUID(), sectionId: ctx.sectionId, date, kind: "planned" as const, createdAt: now }));

  const ids = replaceable.map((s) => s.id);
  const statements = [ctx.db.update(section).set({ schedule: weekdays }).where(eq(section.id, ctx.sectionId))];
  // Re-checked inside the batch: attendance saved meanwhile keeps its session.
  for (let i = 0; i < ids.length; i += 90) {
    statements.push(
      ctx.db
        .delete(classSession)
        .where(and(inArray(classSession.id, ids.slice(i, i + 90)), isNull(classSession.takenAt), eq(classSession.kind, "planned"))) as never,
    );
  }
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

// ---- Taking attendance (CONTEXT.md: Absence, Excused Absence, Attendance Failure) ----

/** The roster for one session, with who was absent and whether it was excused. */
export async function getSessionSheet(ctx: PlanContext, sessionId: string) {
  const role = await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId);
  assertCan(ctx.actor, "takeAttendance", { role });
  const session = await ctx.db
    .select({ id: classSession.id, date: classSession.date, cancelledAt: classSession.cancelledAt, takenAt: classSession.takenAt })
    .from(classSession)
    .where(and(eq(classSession.id, sessionId), eq(classSession.sectionId, ctx.sectionId)))
    .get();
  if (!session) throw new Forbidden("takeAttendance");
  const [students, absences, closed] = await Promise.all([
    ctx.db
      .select({ id: enrollment.id, code: enrollment.studentCode, name: enrollment.name })
      .from(enrollment)
      .where(and(eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
      .orderBy(asc(enrollment.position)),
    ctx.db.select({ enrollmentId: absence.enrollmentId, excused: absence.excused }).from(absence).where(eq(absence.sessionId, sessionId)),
    isClosed(ctx.db, ctx.sectionId),
  ]);
  return {
    session: { id: session.id, date: session.date, cancelled: session.cancelledAt !== null, taken: session.takenAt !== null },
    closed,
    mayExcuse: can(ctx.actor, "excuseAbsence", { role }),
    students: students.map((s) => {
      const a = absences.find((x) => x.enrollmentId === s.id);
      return { ...s, absent: a !== undefined, excused: a?.excused ?? false };
    }),
  };
}

/** Saves a whole session at once: everyone not listed was present. Excuses already given stay. */
export async function saveAttendance(ctx: PlanContext, sessionId: string, absentIds: string[], authorId: string): Promise<Done> {
  const sheet = await getSessionSheet(ctx, sessionId);
  if (sheet.closed) return { ok: false, error: CLOSED_ERROR };
  if (sheet.session.cancelled) return { ok: false, error: "Esta sesión está cancelada." };
  if (sheet.session.date > todayInColombia()) return { ok: false, error: "Esta sesión aún no ha ocurrido." };
  const roster = new Set(sheet.students.map((s) => s.id));
  const absent = new Set(absentIds.filter((id) => roster.has(id)));
  const now = new Date();
  // Only the teacher can undo an excused absence: for anyone else an excused student stays absent.
  const removed = sheet.students.filter((s) => s.absent && !absent.has(s.id) && (sheet.mayExcuse || !s.excused)).map((s) => s.id);
  const added = [...absent].filter((id) => !sheet.students.find((s) => s.id === id)?.absent);
  await runAll(ctx.db, [
    ctx.db.update(classSession).set({ takenAt: now }).where(eq(classSession.id, sessionId)),
    ...chunks(removed, 90).map((ids) => ctx.db.delete(absence).where(and(eq(absence.sessionId, sessionId), inArray(absence.enrollmentId, ids)))),
    // 5 columns per row, within D1's 100 bound parameters.
    ...chunks(added, 19).map((ids) =>
      ctx.db
        .insert(absence)
        .values(ids.map((enrollmentId) => ({ sessionId, enrollmentId, excused: false, recordedBy: authorId, recordedAt: now })))
        // Two people saving the same session at once: the second one's absences are already there.
        .onConflictDoNothing(),
    ),
  ]);
  return { ok: true };
}

const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** Only the teacher (or an admin) excuses an absence. */
export async function setExcused(ctx: PlanContext, sessionId: string, enrollmentId: string, excused: boolean): Promise<Done> {
  assertCan(ctx.actor, "excuseAbsence", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const own = await ctx.db
    .select({ id: classSession.id })
    .from(classSession)
    .where(and(eq(classSession.id, sessionId), eq(classSession.sectionId, ctx.sectionId)))
    .get();
  if (!own) return { ok: false, error: "Esa sesión no es de este grupo." };
  const [changed] = await runAll(ctx.db, [
    ctx.db.update(absence).set({ excused }).where(and(eq(absence.sessionId, sessionId), eq(absence.enrollmentId, enrollmentId))),
  ]);
  return changed === 0 ? { ok: false, error: "Ese estudiante no tiene inasistencia en esta sesión." } : { ok: true };
}

export type AttendanceStanding = {
  planned: number;
  unexcused: number;
  excused: number;
  /** The most unexcused absences that still pass: 20 % of planned sessions. */
  allowed: number;
  /** At 15 % of planned sessions or more. */
  alert: boolean;
  /** Strictly more than 20 % of planned sessions unexcused. */
  failed: boolean;
};

/** Pure: a student's standing from the counts. */
export function standing(planned: number, unexcused: number, excused: number): AttendanceStanding {
  return {
    planned,
    unexcused,
    excused,
    allowed: Math.floor(planned / 5),
    alert: planned > 0 && unexcused * 100 >= planned * 15,
    failed: unexcused * 5 > planned,
  };
}

/** Every active student's standing in the section (or one student's). Callers check access. */
export async function attendanceStandings(db: Db, sectionId: string, enrollmentId?: string) {
  const [sessions, absences] = await Promise.all([
    db
      .select({ id: classSession.id })
      .from(classSession)
      .where(and(eq(classSession.sectionId, sectionId), isNull(classSession.cancelledAt))),
    db
      .select({ enrollmentId: absence.enrollmentId, excused: absence.excused })
      .from(absence)
      .innerJoin(classSession, eq(classSession.id, absence.sessionId))
      .where(
        and(eq(classSession.sectionId, sectionId), isNull(classSession.cancelledAt), enrollmentId ? eq(absence.enrollmentId, enrollmentId) : undefined),
      ),
  ]);
  const counts = new Map<string, { unexcused: number; excused: number }>();
  for (const a of absences) {
    const c = counts.get(a.enrollmentId) ?? { unexcused: 0, excused: 0 };
    if (a.excused) c.excused++;
    else c.unexcused++;
    counts.set(a.enrollmentId, c);
  }
  return {
    planned: sessions.length,
    of: (id: string) => standing(sessions.length, counts.get(id)?.unexcused ?? 0, counts.get(id)?.excused ?? 0),
  };
}
