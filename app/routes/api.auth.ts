import type { Route } from "./+types/api.auth";
import { getAuth } from "~/auth.server";

// Better Auth's endpoints: sign-in with Google, the OAuth callback, sign-out, session.
export function loader({ request }: Route.LoaderArgs) {
  return getAuth().handler(request);
}

export function action({ request }: Route.ActionArgs) {
  return getAuth().handler(request);
}
