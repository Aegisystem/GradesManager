import { env } from "cloudflare:workers";
import { useState, type ReactNode } from "react";
import { data, useSearchParams } from "react-router";

import type { Route } from "./+types/grupos.exportar";
import { ExportButtons } from "~/components/export-buttons";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { activityDoc, finalDoc, gradebookDoc, pendingIn, periodDoc, type SectionInfo } from "~/lib/export/document";
import { Forbidden } from "~/services/forbidden";
import { getGradebook } from "~/services/section-grades.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Exportar · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Exportar" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  try {
    const [book, section] = await Promise.all([
      getGradebook({ db, actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId }, { detail: true }),
      getSectionHeader(db, params.sectionId),
    ]);
    if (!section) throw NOT_FOUND();
    return { name: user.name || user.email, section, book };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

function Pending({ count, activity = false }: { count: number; activity?: boolean }) {
  if (count === 0) return <p className="text-sm text-ink-muted">Todos tienen su nota.</p>;
  return (
    <p className="text-sm font-semibold text-alert">
      {activity
        ? `${count} ${count === 1 ? "estudiante sigue pendiente" : "estudiantes siguen pendientes"}.`
        : `${count} ${count === 1 ? "estudiante tiene" : "estudiantes tienen"} notas pendientes: lo que falta cuenta como 0.`}
    </p>
  );
}

const SELECT = "h-10 w-full rounded-md border border-rule-strong bg-panel px-3 text-sm text-ink sm:w-72";

/** One document per row: what it is on the left, the choice and the two formats on the right. */
function Doc({ title, id, children, picker, downloads }: { title: string; id: string; children: ReactNode; picker?: ReactNode; downloads: ReactNode }) {
  return (
    <li className="grid gap-x-8 gap-y-3 border-b border-rule py-5 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0 space-y-1">
        <h2 id={id} className="font-serif text-lg leading-snug font-semibold">
          {title}
        </h2>
        {children}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between lg:justify-end">
        {picker}
        {downloads}
      </div>
    </li>
  );
}

export default function Exportar({ loaderData }: Route.ComponentProps) {
  const { section, book } = loaderData;
  const info: SectionInfo = section;
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const activities = periods.flatMap((p) => p.categories.flatMap((c) => c.activities.map((a) => ({ ...a, periodId: p.id }))));
  const [params] = useSearchParams();
  const asked = params.get("actividad");
  const [activityId, setActivityId] = useState(activities.some((a) => a.id === asked) ? asked! : (activities[0]?.id ?? ""));
  const [periodId, setPeriodId] = useState(periods[0]?.id ?? "");
  const activity = activities.find((a) => a.id === activityId);
  const period = periods.find((p) => p.id === periodId);
  const activityPending = activity ? book.rows.filter((r) => r.activities[activity.id] == null && !r.exempt.includes(activity.id)).length : 0;

  return (
    <>
      <SectionShell name={loaderData.name} section={section} current="exportar">
        <PageHeader title="Exportar notas">
          <p>En Excel o en PDF, en el orden de la MATR43. Los retirados no aparecen.</p>
        </PageHeader>

        {book.planTotal !== 10000 && (
          <p className="mt-6 rounded-md border border-alert px-3 py-2 text-sm font-semibold text-alert">
            El plan de evaluación no suma 100 %: las notas exportadas no son confiables hasta que lo ajustes.
          </p>
        )}

        {book.rows.length === 0 ? (
          <p className="mt-8 text-ink-muted">Este grupo no tiene estudiantes en la lista de clase.</p>
        ) : periods.length === 0 ? (
          <p className="mt-8 text-ink-muted">El plan aún no tiene actividades.</p>
        ) : (
          <ul className="mt-2">
            <Doc
              id="doc-actividad"
              title="Notas de una actividad"
              picker={
                <select aria-labelledby="doc-actividad" value={activityId} onChange={(e) => setActivityId(e.currentTarget.value)} className={SELECT}>
                  {periods.map((p) => (
                    <optgroup key={p.id} label={p.name}>
                      {activities
                        .filter((a) => a.periodId === p.id)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                            {a.published ? "" : " (sin publicar)"}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              }
              downloads={<ExportButtons what={`las notas de ${activity?.name ?? "la actividad"}`} make={() => activityDoc(book, info, activityId)} />}
            >
              <p className="text-sm text-ink-muted">Cada estudiante con sus criterios, Tarde, No entregó, No cuenta, la nota y la observación.</p>
              <Pending count={activityPending} activity />
            </Doc>

            <Doc
              id="doc-corte"
              title="Nota de un corte"
              picker={
                <select aria-labelledby="doc-corte" value={periodId} onChange={(e) => setPeriodId(e.currentTarget.value)} className={SELECT}>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              }
              downloads={<ExportButtons what={`las notas del ${period?.name ?? "corte"}`} make={() => periodDoc(book, info, periodId)} />}
            >
              <p className="text-sm text-ink-muted">Código, nombre, la nota de cada parte del plan y la del corte, con 2 decimales. Lista para reportar.</p>
              <Pending count={pendingIn(book, periodId)} />
            </Doc>

            <Doc id="doc-definitivas" title="Definitivas" downloads={<ExportButtons what="las definitivas" make={() => finalDoc(book, info)} />}>
              <p className="text-sm text-ink-muted">La nota de cada corte, los puntos ganados, la definitiva y la pérdida por inasistencia.</p>
              <Pending count={pendingIn(book)} />
            </Doc>

            <Doc id="doc-sabana" title="Sábana completa" downloads={<ExportButtons what="la sábana completa" make={() => gradebookDoc(book, info)} />}>
              <p className="text-sm text-ink-muted">
                Excel: toda la sábana en una hoja y una hoja por actividad. PDF: un resumen y el detalle de cada corte.
              </p>
            </Doc>
          </ul>
        )}
      </SectionShell>
    </>
  );
}
