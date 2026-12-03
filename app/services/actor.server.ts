import { data } from "react-router";

import type { Db } from "~/db/client";
import { isAdminEmail } from "~/lib/admin-emails";
import type { Action, Actor, Scope } from "~/lib/permissions";
import { can } from "~/lib/permissions";
import { isActiveTeacher } from "./teachers.server";

/**
 * Who the signed-in person is, independent of any section. Roles hang on the
 * email, so an email Google has not verified gets none.
 */
export async function actorFor(
  db: Db,
  user: { email: string; emailVerified: boolean },
  adminEmails: string | undefined,
): Promise<Actor> {
  if (!user.emailVerified) return { isAdmin: false, isTeacher: false };
  return {
    isAdmin: isAdminEmail(user.email, adminEmails),
    isTeacher: await isActiveTeacher(db, user.email),
  };
}

/** Throws a 404 unless `can` allows it, so protected pages do not reveal that they exist. */
export function ensureAllowed(actor: Actor, action: Action, scope?: Scope): void {
  if (!can(actor, action, scope)) throw data("No encontramos la página que buscas.", { status: 404 });
}
