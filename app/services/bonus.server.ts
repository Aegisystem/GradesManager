import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { activity, bonusPoint, enrollment } from "~/db/schema";
import { parseReason } from "~/lib/reason";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { assertCan } from "./forbidden";
import { recordEntry, recordEntryIf } from "./history.server";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Bonus Points (CONTEXT.md): tenths the teacher adds to a student's final
 * grade, each with a reason. Once anything is published, adding or removing
 * one goes to History in the same batch.
 */

type Done = { ok: true } | { ok: false; error: string; field?: string };

const BONUS_FORMAT = "Escribe los puntos como un número de 0,001 a 5, con hasta 3 decimales, por ejemplo 0,3.";

/** "0,3" or "0.3" → 300 thousandths; from 0,001 to 5. */
export function parseBonus(raw: unknown): { ok: true; value: number } | { ok: false; error: string } {
  const text = typeof raw === "string" ? raw.trim().replace(",", ".") : "";
  if (!/^\d(\.\d{1,3})?$/.test(text)) return { ok: false, error: BONUS_FORMAT };
  const value = Math.round(Number(text) * 1000);
  if (value <= 0 || value > 5000) return { ok: false, error: BONUS_FORMAT };
  return { ok: true, value };
}

async function authorize(ctx: PlanContext) {
  assertCan(ctx.actor, "publishGrades", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
}

async function anyPublished(db: Db, sectionId: string) {
  return (await db
    .select({ id: activity.id })
    .from(activity)
    .where(and(eq(activity.sectionId, sectionId), isNotNull(activity.publishedAt)))
    .get()) !== undefined;
}

export async function addBonus(ctx: PlanContext, enrollmentId: string, input: { amount: unknown; reason: unknown }, authorId: string): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const student = await ctx.db
    .select({ id: enrollment.id, name: enrollment.name })
    .from(enrollment)
    .where(and(eq(enrollment.id, enrollmentId), eq(enrollment.sectionId, ctx.sectionId), isNull(enrollment.withdrawnAt)))
    .get();
  if (!student) return { ok: false, error: "Elige un estudiante de la lista de clase.", field: "enrollmentId" };
  const amount = parseBonus(input.amount);
  if (!amount.ok) return { ok: false, error: amount.error, field: "amount" };
  const reason = parseReason(input.reason);
  if (!reason.ok) return { ok: false, error: reason.error, field: "reason" };
  const now = new Date();
  await runAll(ctx.db, [
    ctx.db.insert(bonusPoint).values({
      id: crypto.randomUUID(),
      sectionId: ctx.sectionId,
      enrollmentId,
      amount: amount.value,
      reason: reason.value,
      createdBy: authorId,
      createdAt: now,
    }),
    ...((await anyPublished(ctx.db, ctx.sectionId))
      ? [
          recordEntry(ctx.db, {
            sectionId: ctx.sectionId,
            kind: "bonus",
            authorId,
            enrollmentId,
            reason: reason.value,
            createdAt: now,
            details: { type: "bonus", action: "added", student: student.name, amount: amount.value, unit: 1000 },
          }),
        ]
      : []),
  ]);
  return { ok: true };
}

export async function removeBonus(ctx: PlanContext, bonusId: string, authorId: string): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const found = await ctx.db
    .select({ id: bonusPoint.id, enrollmentId: bonusPoint.enrollmentId, amount: bonusPoint.amount, reason: bonusPoint.reason, student: enrollment.name })
    .from(bonusPoint)
    .innerJoin(enrollment, eq(enrollment.id, bonusPoint.enrollmentId))
    .where(and(eq(bonusPoint.id, bonusId), eq(bonusPoint.sectionId, ctx.sectionId), isNull(bonusPoint.removedAt)))
    .get();
  if (!found) return { ok: false, error: "Esos puntos ya no están." };
  const now = new Date();
  const published = await anyPublished(ctx.db, ctx.sectionId);
  const [changed] = await runAll(ctx.db, [
    ctx.db
      .update(bonusPoint)
      .set({ removedAt: now, removedBy: authorId })
      .where(and(eq(bonusPoint.id, bonusId), isNull(bonusPoint.removedAt))),
    ...(published
      ? [
          // Recorded only if this removal took effect (the previous statement changed a row).
          recordEntryIf(
            ctx.db,
            {
              sectionId: ctx.sectionId,
              kind: "bonus",
              authorId,
              enrollmentId: found.enrollmentId,
              reason: found.reason,
              createdAt: now,
              details: { type: "bonus", action: "removed", student: found.student, amount: found.amount, unit: 1000 },
            },
            sql`changes() = 1`,
          ),
        ]
      : []),
  ]);
  return changed === 0 ? { ok: false, error: "Esos puntos ya no están." } : { ok: true };
}

/** Active bonus entries of the section (or of one student), oldest first. Callers check access. */
export function listBonus(db: Db, sectionId: string, enrollmentId?: string) {
  return db
    .select({ id: bonusPoint.id, enrollmentId: bonusPoint.enrollmentId, amount: bonusPoint.amount, reason: bonusPoint.reason, createdAt: bonusPoint.createdAt })
    .from(bonusPoint)
    .where(
      and(
        eq(bonusPoint.sectionId, sectionId),
        isNull(bonusPoint.removedAt),
        enrollmentId ? eq(bonusPoint.enrollmentId, enrollmentId) : undefined,
      ),
    )
    .orderBy(asc(bonusPoint.createdAt));
}
