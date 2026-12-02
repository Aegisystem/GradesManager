import type { ReactNode } from "react";

import { LEGAL } from "~/lib/legal";
import { SiteFooter } from "./site-footer";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12 leading-relaxed text-gray-800 dark:text-gray-200">
      <p className="text-sm font-medium text-gray-500">GradesManager</p>
      <h1 className="mt-1 text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-gray-500">Vigente desde el {LEGAL.effectiveDate}.</p>
      <div className="legal-body mt-8 space-y-4">{children}</div>
      <SiteFooter />
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Bullets({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-6">{children}</ul>;
}
