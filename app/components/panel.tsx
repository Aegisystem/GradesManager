import type { ReactNode } from "react";

/**
 * A titled panel: the title, an optional code line under it (section code and
 * group), and the content below a rule. `accent` is reserved for what comes
 * next for the person (what a student needs to pass); `figure` is a number
 * shown large under the title, as in that case.
 */
export function Panel({
  title,
  code,
  suffix,
  figure,
  accent = false,
  headingLevel = 2,
  children,
}: {
  title: string;
  code?: string;
  suffix?: string;
  figure?: string;
  accent?: boolean;
  headingLevel?: 1 | 2;
  children?: ReactNode;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section className={`rounded-md border ${accent ? "border-accent" : "border-rule"} bg-panel`}>
      <div className={`rounded-t-md px-4 py-4 sm:px-5 ${accent ? "bg-accent-soft" : ""}`}>
        <Heading className={`${headingLevel === 1 ? "text-2xl sm:text-[1.75rem]" : "text-lg sm:text-xl"} leading-tight font-semibold text-balance`}>
          {title}
        </Heading>
        {code && (
          <p className="mt-1 text-sm text-ink-muted">
            {code}
            {suffix && ` · ${suffix}`}
          </p>
        )}
        {figure && <p className="mt-2 text-4xl leading-none font-semibold text-accent">{figure}</p>}
      </div>
      {children && <div className="space-y-3 border-t border-rule px-4 py-4 text-ink sm:px-5">{children}</div>}
    </section>
  );
}
