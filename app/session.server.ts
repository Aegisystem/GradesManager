import { env } from "cloudflare:workers";
import { data, redirect } from "react-router";

import { getAuth } from "~/auth.server";
import { getDb } from "~/db/client";
import { isAdminEmail } from "~/lib/admin-emails";
import type { Action, Actor } from "~/lib/permissions";
import { can } from "~/lib/permissions";
import { isActiveTeacher } from "~/services/teachers.server";

export type SignedIn = {
  user: { id: string; name: string; email: string; image: string | null };
  actor: Actor;
};

/** The signed-in person, or null. */
export async function getSignedIn(request: Request): Promise<SignedIn | null> {
  const result = await getAuth().api.getSession({ headers: request.headers });
  if (!result) return null;
  const { id, name, email, image, emailVerified } = result.user;
  // Sign-in already rejects unverified emails; this keeps roles off them regardless.
  const verified = emailVerified === true;
  return {
    user: { id, name, email, image: image ?? null },
    actor: {
      isAdmin: verified && isAdminEmail(email, env.ADMIN_EMAILS),
      isTeacher: verified && (await isActiveTeacher(getDb(env.DB), email)),
    },
  };
}

/** The signed-in person, or a redirect to the sign-in page. */
export async function requireSignedIn(request: Request): Promise<SignedIn> {
  const signedIn = await getSignedIn(request);
  if (!signedIn) throw redirect("/entrar");
  return signedIn;
}

/**
 * The signed-in person, allowed to do `action`. Anyone else gets a 404, so
 * protected pages do not reveal that they exist.
 */
export async function requireAllowed(request: Request, action: Action): Promise<SignedIn> {
  const signedIn = await requireSignedIn(request);
  if (!can(signedIn.actor, action)) throw data("No encontramos la página que buscas.", { status: 404 });
  return signedIn;
}
