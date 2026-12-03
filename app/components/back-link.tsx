import type { ReactNode } from "react";
import { Link } from "react-router";

/** The way back to the page above, at the top of a page. A drawn arrow, then the destination. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <p className="mb-4">
      <Link to={to} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline">
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="square"
        >
          <path d="M13.5 8H3M7.5 3.5 3 8l4.5 4.5" />
        </svg>
        {children}
      </Link>
    </p>
  );
}
