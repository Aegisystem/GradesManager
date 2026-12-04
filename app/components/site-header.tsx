import { useState } from "react";
import { Link } from "react-router";

import { authClient } from "~/lib/auth-client";
import { displayName, initials } from "~/lib/display-name";
import { ThemePicker } from "./theme-picker";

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

/** The acta: a sheet with a folded corner and ruled lines. Drawn, one stroke weight. */
export function ActaMark({ className = "size-[22px]" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" className={className}>
      <path d="M4 2.8h10l4 4v12.4H4z" strokeLinejoin="round" />
      <path d="M14 2.8v4h4" strokeLinejoin="round" />
      <path d="M7.5 10.5h7M7.5 13.5h7M7.5 16.5h4" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The masthead: a navy band with the mark and wordmark, the theme picker, and
 * the person (initials, name in normal case) with «Salir» when signed in.
 * `wide` matches the pages with a sidebar or fichas, so everything shares one left edge.
 */
export function SiteHeader({ signedInName: name, wide = false }: { signedInName?: string; wide?: boolean }) {
  return (
    <header className="bg-masthead text-on-masthead">
      <div className={`mx-auto flex h-15 ${wide ? "max-w-7xl" : "max-w-3xl"} items-center justify-between gap-4 px-4 sm:px-6`}>
        <Link to={name ? "/inicio" : "/"} className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-on-masthead no-underline">
          <ActaMark />
          GradesManager
        </Link>
        <div className="flex min-w-0 items-center gap-3 sm:gap-5">
          <ThemePicker />
          {name ? (
            <div className="flex min-w-0 items-center gap-3 text-sm">
              {/* Decorative; on a phone the theme icons need its room. */}
              <span aria-hidden="true" className="hidden size-8 shrink-0 place-items-center rounded-full bg-white/15 text-xs font-semibold sm:grid">
                {initials(name)}
              </span>
              <span className="sr-only truncate text-white/85 sm:not-sr-only" title={name}>
                {displayName(name)}
              </span>
              <SignOutButton />
            </div>
          ) : (
            <Link to="/entrar" className={`${TAP_TARGET} text-sm font-semibold text-on-masthead underline underline-offset-4`}>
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
      className={`${TAP_TARGET} shrink-0 cursor-pointer font-semibold text-on-masthead underline underline-offset-4 disabled:cursor-wait disabled:no-underline`}
    >
      {leaving ? "Saliendo…" : "Salir"}
    </button>
  );
}
