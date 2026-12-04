import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { activity, assistantActivity, enrollment, section, teachingAssistant, term } from "~/db/schema";
import { isPlausibleEmail, normalizeEmail } from "~/lib/email";
import { CLOSED_ERROR, isClosed } from "./closing.server";
import { assertCan } from "./forbidden";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Teaching Assistants (CONTEXT.md): invited per section by email, assigned
 * activities, and allowed to grade those before they are published and to
 * take attendance. Every other restriction lives in lib/permissions.ts.
 */

type Done = { ok: true } | { ok: false; error: string; field?: string };

async function authorize(ctx: PlanContext) {
  assertCan(ctx.actor, "manageSection", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
}

export async function listAssistants(ctx: PlanContext) {
  await authorize(ctx);
  const [assistants, assigned] = await Promise.all([
    ctx.db
      .select({ id: teachingAssistant.id, email: teachingAssistant.email })
      .from(teachingAssistant)
      .where(and(eq(teachingAssistant.sectionId, ctx.sectionId), isNull(teachingAssistant.removedAt)))
      .orderBy(asc(teachingAssistant.invitedAt)),
    ctx.db
      .select({ assistantId: assistantActivity.assistantId, activityId: assistantActivity.activityId })
      .from(assistantActivity)
      .innerJoin(teachingAssistant, eq(teachingAssistant.id, assistantActivity.assistantId))
      .where(eq(teachingAssistant.sectionId, ctx.sectionId)),
  ]);
  return assistants.map((a) => ({ ...a, activityIds: assigned.filter((x) => x.assistantId === a.id).map((x) => x.activityId) }));
}

export async function inviteAssistant(ctx: PlanContext, rawEmail: unknown): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const email = typeof rawEmail === "string" ? normalizeEmail(rawEmail) : "";
  if (!isPlausibleEmail(email)) return { ok: false, error: "Escribe un correo válido.", field: "email" };
  const existing = await ctx.db
    .select({ id: teachingAssistant.id })
    .from(teachingAssistant)
    .where(and(eq(teachingAssistant.sectionId, ctx.sectionId), eq(teachingAssistant.email, email), isNull(teachingAssistant.removedAt)))
    .get();
  if (existing) return { ok: false, error: "Ese correo ya es monitor de este grupo.", field: "email" };
  // A student of this section would grade themselves.
  const student = await ctx.db
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.sectionId, ctx.sectionId), eq(enrollment.email, email), isNull(enrollment.withdrawnAt)))
    .get();
  if (student) return { ok: false, error: "Ese correo es de un estudiante de este grupo; no puede ser su monitor.", field: "email" };
  await ctx.db.insert(teachingAssistant).values({ id: crypto.randomUUID(), sectionId: ctx.sectionId, email, invitedAt: new Date() });
  return { ok: true };
}

export async function removeAssistant(ctx: PlanContext, assistantId: string): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  await ctx.db
    .update(teachingAssistant)
    .set({ removedAt: new Date() })
    .where(and(eq(teachingAssistant.id, assistantId), eq(teachingAssistant.sectionId, ctx.sectionId)));
  return { ok: true };
}

/** Sets exactly which of this section's activities the assistant may grade. */
export async function assignActivities(ctx: PlanContext, assistantId: string, activityIds: string[]): Promise<Done> {
  await authorize(ctx);
  if (await isClosed(ctx.db, ctx.sectionId)) return { ok: false, error: CLOSED_ERROR };
  const assistant = await ctx.db
    .select({ id: teachingAssistant.id })
    .from(teachingAssistant)
    .where(and(eq(teachingAssistant.id, assistantId), eq(teachingAssistant.sectionId, ctx.sectionId), isNull(teachingAssistant.removedAt)))
    .get();
  if (!assistant) return { ok: false, error: "Ese monitor ya no está en este grupo." };
  // Only ids of this section's activities count; anything else is ignored.
  const wanted = new Set(activityIds);
  const own = (await ctx.db.select({ id: activity.id }).from(activity).where(eq(activity.sectionId, ctx.sectionId)))
    .map((a) => a.id)
    .filter((id) => wanted.has(id));
  const rows = own.map((activityId) => ({ assistantId, activityId }));
  await runAll(ctx.db, [
    ctx.db.delete(assistantActivity).where(eq(assistantActivity.assistantId, assistantId)),
    // 2 columns per row, within D1's 100 bound parameters.
    ...Array.from({ length: Math.ceil(rows.length / 45) }, (_, i) => ctx.db.insert(assistantActivity).values(rows.slice(i * 45, (i + 1) * 45))),
  ]);
  return { ok: true };
}

/** Whether this person, as teaching assistant of the section, was assigned the activity. */
export async function isAssigned(db: Db, email: string, sectionId: string, activityId: string): Promise<boolean> {
  const row = await db
    .select({ id: assistantActivity.activityId })
    .from(assistantActivity)
    .innerJoin(teachingAssistant, eq(teachingAssistant.id, assistantActivity.assistantId))
    .where(
      and(
        eq(teachingAssistant.sectionId, sectionId),
        eq(teachingAssistant.email, normalizeEmail(email)),
        isNull(teachingAssistant.removedAt),
        eq(assistantActivity.activityId, activityId),
      ),
    )
    .get();
  return row !== undefined;
}

/** The sections where this person assists, with the unpublished activities they may grade. */
export async function listMyAssisting(db: Db, person: { email: string; emailVerified: boolean }) {
  if (!person.emailVerified) return [];
  const rows = await db
    .select({
      sectionId: section.id,
      subjectCode: section.subjectCode,
      subjectName: section.subjectName,
      sectionNumber: section.sectionNumber,
      termCode: term.code,
      activityId: activity.id,
      activityName: activity.name,
      publishedAt: activity.publishedAt,
    })
    .from(teachingAssistant)
    .innerJoin(section, eq(section.id, teachingAssistant.sectionId))
    .innerJoin(term, eq(term.id, section.termId))
    .leftJoin(assistantActivity, eq(assistantActivity.assistantId, teachingAssistant.id))
    .leftJoin(activity, eq(activity.id, assistantActivity.activityId))
    .where(and(eq(teachingAssistant.email, normalizeEmail(person.email)), isNull(teachingAssistant.removedAt)));
  const bySection = new Map<string, { id: string; subjectCode: string; subjectName: string; sectionNumber: string; termCode: string; activities: { id: string; name: string }[] }>();
  for (const r of rows) {
    let s = bySection.get(r.sectionId);
    if (!s) {
      s = { id: r.sectionId, subjectCode: r.subjectCode, subjectName: r.subjectName, sectionNumber: r.sectionNumber, termCode: r.termCode, activities: [] };
      bySection.set(r.sectionId, s);
    }
    if (r.activityId && r.activityName && !r.publishedAt) s.activities.push({ id: r.activityId, name: r.activityName });
  }
  return [...bySection.values()];
}
