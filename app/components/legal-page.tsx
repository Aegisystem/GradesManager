import type { ReactNode } from "react";

import { LEGAL } from "~/lib/legal";
import { SiteFooter } from "./site-footer";
import { SessionAwareSiteHeader } from "./site-header";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <SessionAwareSiteHeader />
      <main className="mx-auto max-w-3xl px-4 pt-10 leading-relaxed sm:px-6 sm:pt-14">
        <h1 className="font-serif text-3xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-ink-muted">Vigente desde el {LEGAL.effectiveDate}.</p>
        <div className="mt-8 max-w-[70ch] space-y-4">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-6">
      <h2 className="font-serif text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Bullets({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-6 marker:text-ink-muted">{children}</ul>;
}
