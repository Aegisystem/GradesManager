import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { runAll } from "~/db/batch";
import type { Db } from "~/db/client";
import { section } from "~/db/schema";
import { parseReason } from "~/lib/reason";
import { assertCan } from "./forbidden";
import { recordEntryIf } from "./history.server";
import type { PlanContext } from "./plan.server";
import { sectionRoleOf } from "./sections.server";

/**
 * Closing a section after reporting final grades (CONTEXT.md: Closed). A closed
 * section is read-only for everyone: every write checks `isClosed` first.
 * Students keep seeing it. Reopening needs a reason and goes to History.
 */

export const CLOSED_ERROR = "Este grupo está cerrado y no admite cambios. Para cambiar algo, reábrelo con un motivo.";

export async function isClosed(db: Db, sectionId: string): Promise<boolean> {
  const row = await db.select({ closedAt: section.closedAt }).from(section).where(eq(section.id, sectionId)).get();
  return row?.closedAt != null;
}

type Done = { ok: true } | { ok: false; error: string; field?: string };

export async function closeSection(ctx: PlanContext, authorId: string): Promise<Done> {
  assertCan(ctx.actor, "manageSection", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
  const now = new Date();
  const [changed] = await runAll(ctx.db, [
    ctx.db.update(section).set({ closedAt: now }).where(and(eq(section.id, ctx.sectionId), isNull(section.closedAt))),
    recordEntryIf(
      ctx.db,
      { sectionId: ctx.sectionId, kind: "closing", authorId, createdAt: now, details: { type: "section", action: "closed" } },
      sql`changes() = 1`,
    ),
  ]);
  return changed === 0 ? { ok: false, error: "Este grupo ya está cerrado." } : { ok: true };
}

export async function reopenSection(ctx: PlanContext, reason: unknown, authorId: string): Promise<Done> {
  assertCan(ctx.actor, "manageSection", { role: await sectionRoleOf(ctx.db, ctx.person, ctx.sectionId) });
  const checked = parseReason(reason);
  if (!checked.ok) return { ok: false, error: checked.error, field: "reason" };
  const now = new Date();
  const [changed] = await runAll(ctx.db, [
    ctx.db.update(section).set({ closedAt: null }).where(and(eq(section.id, ctx.sectionId), isNotNull(section.closedAt))),
    recordEntryIf(
      ctx.db,
      {
        sectionId: ctx.sectionId,
        kind: "reopening",
        authorId,
        reason: checked.value,
        createdAt: now,
        details: { type: "section", action: "reopened" },
      },
      sql`changes() = 1`,
    ),
  ]);
  return changed === 0 ? { ok: false, error: "Este grupo no está cerrado." } : { ok: true };
}
