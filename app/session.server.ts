import { env } from "cloudflare:workers";
import { redirect } from "react-router";

import { getAuth } from "~/auth.server";
import { getDb } from "~/db/client";
import type { Action, Actor } from "~/lib/permissions";
import { actorFor, ensureAllowed } from "~/services/actor.server";

export type SignedIn = {
  user: { id: string; name: string; email: string; image: string | null };
  actor: Actor;
};

// Layout and child loaders of one navigation share the request: resolve it once.
const resolved = new WeakMap<Request, Promise<SignedIn | null>>();

async function resolve(request: Request): Promise<SignedIn | null> {
  const result = await getAuth().api.getSession({ headers: request.headers });
  if (!result) return null;
  const { id, name, email, image, emailVerified } = result.user;
  return {
    user: { id, name, email, image: image ?? null },
    actor: await actorFor(getDb(env.DB), { email, emailVerified: emailVerified === true }, env.ADMIN_EMAILS),
  };
}

/** The signed-in person with their roles, or null. */
export function getSignedIn(request: Request): Promise<SignedIn | null> {
  let pending = resolved.get(request);
  if (!pending) {
    pending = resolve(request);
    resolved.set(request, pending);
  }
  return pending;
}

/** Whether a session exists, without resolving roles (no teacher lookup). */
export async function hasSession(request: Request): Promise<boolean> {
  return (await getAuth().api.getSession({ headers: request.headers })) !== null;
}

/** The signed-in person, or a redirect to the sign-in page. */
export async function requireSignedIn(request: Request): Promise<SignedIn> {
  const signedIn = await getSignedIn(request);
  if (!signedIn) throw redirect("/entrar");
  return signedIn;
}

/** The signed-in person, allowed to do `action`; anyone else gets a 404. */
export async function requireAllowed(request: Request, action: Action): Promise<SignedIn> {
  const signedIn = await requireSignedIn(request);
  ensureAllowed(signedIn.actor, action);
  return signedIn;
}
