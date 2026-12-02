import { useState } from "react";
import { Link } from "react-router";

import { authClient } from "~/lib/auth-client";

/** Yellow livery band with the painted wordmark, then the double pinstripe. */
export function SiteHeader({ signedInName }: { signedInName?: string }) {
  return (
    <header>
      <div className="border-b border-[#151515] bg-enamel-yellow text-on-yellow">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="font-sign text-lg no-underline sm:text-xl">
            GradesManager
          </Link>
          {signedInName ? (
            <div className="flex min-w-0 items-center gap-4 text-sm">
              <span className="truncate" title={signedInName}>
                {signedInName}
              </span>
              <SignOutButton />
            </div>
          ) : (
            <Link to="/entrar" className="text-sm font-semibold underline">
              Entrar
            </Link>
          )}
        </div>
      </div>
      <div className="livery-stripe" aria-hidden="true" />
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
      className="shrink-0 cursor-pointer font-semibold underline underline-offset-4 disabled:cursor-wait disabled:no-underline"
    >
      {leaving ? "Saliendo…" : "Salir"}
    </button>
  );
}
