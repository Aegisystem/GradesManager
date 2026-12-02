import { and, desc, eq, ne } from "drizzle-orm";

import type { Db } from "~/db/client";
import { term } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { parseTermInput, type TermErrors, type TermInput } from "~/lib/term-input";
import { assertCan } from "./forbidden";

export type TermResult = { ok: true } | { ok: false; errors: TermErrors };

const DUPLICATE: TermErrors = { code: "Ya existe un periodo con ese código." };

/** Terms are readable by anyone signed in: teachers pick one when creating a section. */
export async function listTerms(db: Db) {
  return db
    .select({ id: term.id, code: term.code, startsOn: term.startsOn, endsOn: term.endsOn })
    .from(term)
    .orderBy(desc(term.startsOn));
}

export async function createTerm(db: Db, actor: Actor, raw: TermInput): Promise<TermResult> {
  assertCan(actor, "manageTerms");
  const parsed = parseTermInput(raw);
  if (!parsed.ok) return parsed;
  const taken = await db.select({ id: term.id }).from(term).where(eq(term.code, parsed.value.code)).get();
  if (taken) return { ok: false, errors: DUPLICATE };
  const now = new Date();
  await db.insert(term).values({ id: crypto.randomUUID(), ...parsed.value, createdAt: now, updatedAt: now });
  return { ok: true };
}

export async function updateTerm(db: Db, actor: Actor, id: string, raw: TermInput): Promise<TermResult> {
  assertCan(actor, "manageTerms");
  const parsed = parseTermInput(raw);
  if (!parsed.ok) return parsed;
  const taken = await db
    .select({ id: term.id })
    .from(term)
    .where(and(eq(term.code, parsed.value.code), ne(term.id, id)))
    .get();
  if (taken) return { ok: false, errors: DUPLICATE };
  await db
    .update(term)
    .set({ ...parsed.value, updatedAt: new Date() })
    .where(eq(term.id, id));
  return { ok: true };
}
