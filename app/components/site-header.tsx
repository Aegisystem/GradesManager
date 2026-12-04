import { useState } from "react";
import { Link } from "react-router";

import { authClient } from "~/lib/auth-client";

const TAP_TARGET = "-mx-2 inline-flex min-h-11 items-center px-2";

/**
 * For static pages (prerendered legal pages, the error page), which have no
 * loader: asks the browser for the session after load. Pages with a loader pass
 * the name to SiteHeader instead, so they make no extra request.
 */
export function SessionAwareSiteHeader() {
  const { data } = authClient.useSession();
  return <SiteHeader signedInName={data ? data.user.name || data.user.email : undefined} />;
}

/**
 * A plain bar: the wordmark, and the person with «Salir» when signed in.
 * `wide` matches the wide pages (grading grid, gradebook) so everything shares one left edge.
 */
export function SiteHeader({ signedInName: name, wide = false }: { signedInName?: string; wide?: boolean }) {

  return (
    <header>
      <div className="border-b border-rule bg-panel">
        <div className={`mx-auto flex h-14 ${wide ? "max-w-6xl" : "max-w-3xl"} items-center justify-between gap-4 px-4 sm:px-6`}>
          <Link to={name ? "/inicio" : "/"} className="text-lg font-semibold tracking-tight text-ink no-underline">
            GradesManager
          </Link>
          {name ? (
            <div className="flex min-w-0 items-center gap-3 text-sm">
              <span className="truncate text-ink-muted" title={name}>
                {name}
              </span>
              <SignOutButton />
            </div>
          ) : (
            <Link to="/entrar" className={`${TAP_TARGET} text-sm font-semibold`}>
              Entrar
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function SignOutButton() {
  const [leaving, setLeaving] = useState(false);
  return (
    <button
      type="button"
      disabled={leaving}
      onClick={async () => {
        setLeaving(true);
        await authClient.signOut();
        window.location.assign("/");
      }}
      className={`${TAP_TARGET} shrink-0 cursor-pointer font-semibold text-accent underline underline-offset-4 disabled:cursor-wait disabled:no-underline`}
    >
      {leaving ? "Saliendo…" : "Salir"}
    </button>
  );
}
