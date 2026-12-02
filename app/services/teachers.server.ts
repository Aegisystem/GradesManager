import { asc, eq, isNull, and } from "drizzle-orm";

import type { Db } from "~/db/client";
import { teacher, user } from "~/db/schema";
import { isPlausibleEmail, normalizeEmail } from "~/lib/email";
import type { Actor } from "~/lib/permissions";
import { assertCan } from "./forbidden";

export type InviteResult =
  | { ok: true; status: "invited" | "reactivated" | "already-active" }
  | { ok: false; error: string };

export async function isActiveTeacher(db: Db, email: string): Promise<boolean> {
  const row = await db
    .select({ id: teacher.id })
    .from(teacher)
    .where(and(eq(teacher.email, normalizeEmail(email)), isNull(teacher.deactivatedAt)))
    .get();
  return row !== undefined;
}

export async function listTeachers(db: Db, actor: Actor) {
  assertCan(actor, "manageTeachers");
  const rows = await db
    .select({
      id: teacher.id,
      email: teacher.email,
      invitedAt: teacher.invitedAt,
      deactivatedAt: teacher.deactivatedAt,
      userId: user.id,
    })
    .from(teacher)
    .leftJoin(user, eq(user.email, teacher.email))
    .orderBy(asc(teacher.email));
  return rows.map(({ userId, ...row }) => ({ ...row, hasSignedIn: userId !== null }));
}

export async function inviteTeacher(db: Db, actor: Actor, rawEmail: string): Promise<InviteResult> {
  assertCan(actor, "manageTeachers");
  const email = normalizeEmail(rawEmail);
  if (!isPlausibleEmail(email)) return { ok: false, error: "Escribe un correo válido." };

  const existing = await db.select().from(teacher).where(eq(teacher.email, email)).get();
  if (existing && existing.deactivatedAt === null) return { ok: true, status: "already-active" };
  if (existing) {
    await db.update(teacher).set({ deactivatedAt: null }).where(eq(teacher.id, existing.id));
    return { ok: true, status: "reactivated" };
  }
  const inserted = await db
    .insert(teacher)
    .values({ id: crypto.randomUUID(), email, invitedAt: new Date() })
    .onConflictDoNothing()
    .returning({ id: teacher.id });
  // Another admin invited the same email in the same instant.
  return { ok: true, status: inserted.length > 0 ? "invited" : "already-active" };
}

export async function setTeacherActive(
  db: Db,
  actor: Actor,
  teacherId: string,
  active: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  assertCan(actor, "manageTeachers");
  const updated = await db
    .update(teacher)
    .set({ deactivatedAt: active ? null : new Date() })
    .where(eq(teacher.id, teacherId))
    .returning({ id: teacher.id });
  return updated.length > 0 ? { ok: true } : { ok: false, error: "No encontramos ese docente." };
}
