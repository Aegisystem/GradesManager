import { env } from "cloudflare:workers";
import { data } from "react-router";

import type { Route } from "./+types/grupos.historial";
import { BackLink } from "~/components/back-link";
import { HistoryEntry } from "~/components/history-entry";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { formatMoment } from "~/lib/dates";
import { Forbidden } from "~/services/forbidden";
import { listSectionHistory } from "~/services/history.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Historial · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Historial · GradesManager" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  try {
    // listSectionHistory checks that this person teaches the section (or is an admin).
    const entries = await listSectionHistory({ db, actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId });
    const section = await getSectionHeader(db, params.sectionId);
    if (!section) throw NOT_FOUND();
    return {
      name: user.name || user.email,
      section,
      entries: entries.map(({ createdAt, ...e }) => ({ ...e, when: formatMoment(createdAt) })),
    };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export default function Historial({ loaderData }: Route.ComponentProps) {
  const { section, entries } = loaderData;
  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}`}>
          {section.subjectCode} · Gr {section.sectionNumber}
        </BackLink>
        <Placard
          tone="red"
          route={section.subjectCode}
          suffix={`GR ${section.sectionNumber}`}
          destination="Historial"
          headingLevel={1}
          enter
        >
          <p>
            Cada publicación, modificación y cambio de plan del grupo, con quién lo hizo, cuándo y por qué. Nada se borra de
            aquí.
          </p>
          <p className="text-sm text-ink-muted">
            Cada estudiante ve las entradas sobre sus propias notas y todos los cambios de plan.
          </p>
        </Placard>
        {entries.length === 0 ? (
          <p className="mt-8 text-ink-muted">Aún no hay nada en el historial. Aparece en cuanto publiques una actividad.</p>
        ) : (
          <ul className="mt-8 border-t border-rule-strong">
            {entries.map((e) => (
              <HistoryEntry key={e.id} entry={e} showStudent />
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
