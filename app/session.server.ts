import { env } from "cloudflare:workers";
import { redirect } from "react-router";

import { getAuth } from "~/auth.server";
import { isAdminEmail } from "~/lib/admin-emails";
import type { Actor } from "~/lib/permissions";

export type SignedIn = {
  user: { id: string; name: string; email: string; image: string | null };
  actor: Actor;
};

/** The signed-in person, or null. */
export async function getSignedIn(request: Request): Promise<SignedIn | null> {
  const result = await getAuth().api.getSession({ headers: request.headers });
  if (!result) return null;
  const { id, name, email, image } = result.user;
  return {
    user: { id, name, email, image: image ?? null },
    actor: {
      isAdmin: isAdminEmail(email, env.ADMIN_EMAILS),
      // Teachers are invited by an admin (#5); nobody is a teacher yet.
      isTeacher: false,
    },
  };
}

/** The signed-in person, or a redirect to the sign-in page. */
export async function requireSignedIn(request: Request): Promise<SignedIn> {
  const signedIn = await getSignedIn(request);
  if (!signedIn) throw redirect("/entrar");
  return signedIn;
}
