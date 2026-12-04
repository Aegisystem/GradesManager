import type { ReactNode } from "react";
import { Link } from "react-router";

import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** A section's pages, in the order a teacher reaches for them. The key is the path after /grupos/:id. */
const PAGES = [
  ["sabana", "Sábana"],
  ["plan", "Plan de evaluación"],
  ["asistencia", "Asistencia"],
  ["", "Lista de clase"],
  ["puntos", "Puntos ganados"],
  ["equipos", "Equipos"],
  ["monitores", "Monitores"],
  ["historial", "Historial"],
  ["exportar", "Exportar"],
] as const;

export type SectionPage = (typeof PAGES)[number][0];

type SectionIdentity = {
  id: string;
  subjectCode: string;
  subjectName: string;
  sectionNumber: string;
  termCode?: string;
};

/**
 * The frame of every teacher page inside a section: the section and its pages
 * in a sidebar on wide screens, a scrolling row of pages on phones, and the
 * page itself in the remaining width. `nav={false}` (teaching assistants)
 * keeps only the section's name and the way back.
 */
export function SectionShell({
  name,
  section,
  current,
  nav = true,
  children,
}: {
  name: string;
  section: SectionIdentity;
  current?: SectionPage;
  nav?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader signedInName={name} wide />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
        <aside className="border-b border-rule pt-4 lg:sticky lg:top-0 lg:max-h-screen lg:self-start lg:overflow-y-auto lg:border-b-0 lg:pt-8">
          <Link to="/inicio" className="text-sm text-ink-muted hover:text-ink">
            Tus grupos
          </Link>
          <p className="mt-2 leading-snug font-semibold text-balance">{section.subjectName}</p>
          <p className="text-sm text-ink-muted">
            {section.subjectCode} · GR {section.sectionNumber}
            {section.termCode && ` · ${section.termCode}`}
          </p>
          {nav && (
            <nav aria-label={`Páginas de ${section.subjectCode} GR ${section.sectionNumber}`} className="-mx-4 mt-3 overflow-x-auto px-4 lg:mx-0 lg:mt-6 lg:px-0">
              <ul className="flex gap-1 pb-2 lg:flex-col lg:pb-0">
                {PAGES.map(([path, label]) => {
                  const active = current === path;
                  return (
                    <li key={path} className="shrink-0">
                      <Link
                        to={`/grupos/${section.id}${path ? `/${path}` : ""}`}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-10 items-center rounded-md px-3 text-sm whitespace-nowrap no-underline ${
                          active ? "bg-subtle font-semibold text-ink" : "text-ink-muted hover:bg-subtle hover:text-ink"
                        }`}
                      >
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </aside>
        <main className="min-w-0 pt-6 lg:pt-8">{children}</main>
      </div>
      <SiteFooter wide />
    </>
  );
}

/**
 * One line for the page: the title, the actions on the right, and at most a
 * line or two of status under the title. No explanatory panels.
 */
export function PageHeader({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule pb-4">
      <div className="min-w-0">
        <h1 className="text-2xl leading-tight font-semibold text-balance">{title}</h1>
        {children && <div className="mt-1.5 space-y-1 text-sm text-ink-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
