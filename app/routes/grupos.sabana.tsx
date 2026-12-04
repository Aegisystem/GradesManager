import { env } from "cloudflare:workers";
import { Fragment } from "react";
import { data, Link } from "react-router";

import type { Route } from "./+types/grupos.sabana";
import { ExportButtons, fetchExport } from "~/components/export-buttons";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { displayName } from "~/lib/display-name";
import { gradebookDoc } from "~/lib/export/document";
import { formatBonus, formatGrade } from "~/lib/grades/grade-input";
import { formatPercent } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import { getGradebook } from "~/services/section-grades.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Sábana · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Sábana · GradesManager" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  try {
    // getGradebook checks that this person teaches the section (or is an admin).
    const book = await getGradebook({ db, actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId });
    const section = await getSectionHeader(db, params.sectionId);
    if (!section) throw NOT_FOUND();
    return { name: user.name || user.email, section, book };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

const PERIOD_EDGE = "border-l border-rule-strong";
const CATEGORY_EDGE = "border-l border-rule";
// The sticky name column keeps its own 1px edge, so scrolled cells never slide under it unruled.
const STICKY = "sticky left-0 z-10 bg-panel after:absolute after:inset-y-0 after:right-0 after:border-r after:border-rule-strong";
const NBSP = " ";

/**
 * A grade, or a dash while there is none. Every grade cell reserves the same
 * trailing slot for the "faltan notas" asterisk, so decimals line up down a column.
 */
function Grade({ fixed, incomplete = false, exempt = false }: { fixed: string | null; incomplete?: boolean; exempt?: boolean }) {
  const marked = fixed !== null && incomplete;
  if (exempt) {
    return (
      <span className="text-xs whitespace-nowrap text-ink-muted">
        no cuenta
        <span aria-hidden="true" className="inline-block w-[0.6em]" />
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap">
      {fixed === null ? <span className="text-ink-muted">—</span> : formatGrade(fixed)}
      <span aria-hidden="true" className="inline-block w-[0.6em] text-left">
        {marked ? "*" : ""}
      </span>
      {marked && <span className="sr-only"> (faltan notas)</span>}
    </span>
  );
}

export default function Sabana({ loaderData }: Route.ComponentProps) {
  const { section, book } = loaderData;
  // A grading period with no categories has nothing to show yet.
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const activityCount = periods.reduce((n, p) => n + p.categories.reduce((m, c) => m + c.activities.length, 0), 0);
  const planOff = book.planTotal !== 10000;
  const edge = (first: boolean, i: number) => (first ? (i === 0 ? PERIOD_EDGE : CATEGORY_EDGE) : "");
  // A standalone activity is one column: its grade is the item's grade, so there is no separate average.
  const single = (c: (typeof periods)[number]["categories"][number]) => c.kind === "single" && c.activities.length === 1;
  const span = (c: (typeof periods)[number]["categories"][number]) => (single(c) ? 1 : c.activities.length + 1);

  return (
    <>
      <SectionShell name={loaderData.name} section={section} current="sabana">
        <PageHeader
          title="Sábana de notas"
          actions={
            book.rows.length > 0 && (
              <ExportButtons
                what="la sábana"
                make={async () => {
                  const data = await fetchExport(section.id);
                  return gradebookDoc(data.book, data.section);
                }}
              />
            )
          }
        >
          <p>Todas las notas, publicadas o no. «Acumulado» es lo que ve cada estudiante: solo cuenta lo publicado. «Definitiva» cuenta todo lo calificado.</p>
            {planOff && (
              <p className="font-semibold text-alert">
                El plan de evaluación suma {formatPercent(book.planTotal)}, no 100{NBSP}%: la definitiva no es confiable hasta
                que lo ajustes.{" "}
                <Link to={`/grupos/${section.id}/plan`} className="underline">
                  Ajustar el plan
                </Link>
              </p>
            )}
        </PageHeader>

        {book.rows.length === 0 ? (
          <p className="mt-8 text-ink-muted">Este grupo no tiene estudiantes en la lista de clase.</p>
        ) : activityCount === 0 ? (
          <p className="mt-8 text-ink-muted">
            Aún no hay actividades. Agrégalas en el{" "}
            <Link to={`/grupos/${section.id}/plan`} className="font-semibold text-ink underline">
              plan de evaluación
            </Link>
            .
          </p>
        ) : (
          <>
            <div
              className="relative mt-8 overflow-x-auto rounded-md border border-rule"
              role="region"
              aria-label={`Sábana de ${section.subjectCode} Gr ${section.sectionNumber}`}
              tabIndex={0}
            >
              <table className="w-full border-collapse text-sm">
                <thead className="bg-panel text-left align-bottom">
                  <tr className="border-b border-rule">
                    <th scope="col" rowSpan={3} className={`${STICKY} min-w-48 px-3 py-2 font-semibold`}>
                      Estudiante
                    </th>
                    {periods.map((p) => (
                      <th
                        key={p.id}
                        scope="col"
                        colSpan={p.categories.reduce((n, c) => n + span(c), 0) + 1}
                        className={`${PERIOD_EDGE} px-2 py-2 font-semibold`}
                      >
                        {p.name} · {formatPercent(p.weight)}
                      </th>
                    ))}
                    <th scope="col" rowSpan={3} className={`${PERIOD_EDGE} px-3 py-2 text-right font-semibold`}>
                      Acumulado
                    </th>
                    <th scope="col" rowSpan={3} className="px-3 py-2 text-right font-semibold">
                      <Link to={`/grupos/${section.id}/puntos`} className="underline">
                        Puntos
                      </Link>
                    </th>
                    <th scope="col" rowSpan={3} className="px-3 py-2 text-right font-semibold">
                      Definitiva
                    </th>
                  </tr>
                  <tr className="border-b border-rule">
                    {periods.map((p) => (
                      <Fragment key={p.id}>
                        {p.categories.map((c, i) =>
                          single(c) ? (
                            <th
                              key={c.id}
                              scope="col"
                              rowSpan={2}
                              className={`${i === 0 ? PERIOD_EDGE : CATEGORY_EDGE} max-w-32 px-2 py-1.5 text-right text-xs font-semibold`}
                            >
                              <Link to={`/grupos/${section.id}/calificar/${c.activities[0].id}`} className="underline">
                                {c.activities[0].name}
                              </Link>
                              <span className="block font-normal text-ink-muted">
                                {formatPercent(c.weight)}
                                {c.activities[0].published ? "" : " · sin publicar"}
                              </span>
                            </th>
                          ) : (
                            <th
                              key={c.id}
                              scope="col"
                              colSpan={span(c)}
                              className={`${i === 0 ? PERIOD_EDGE : CATEGORY_EDGE} px-2 py-1.5 font-semibold`}
                            >
                              {c.name} · {formatPercent(c.weight)}
                            </th>
                          ),
                        )}
                        <th scope="col" rowSpan={2} className={`${CATEGORY_EDGE} px-2 py-1.5 text-right font-semibold whitespace-nowrap`}>
                          {p.name}
                        </th>
                      </Fragment>
                    ))}
                  </tr>
                  <tr className="border-b border-rule-strong">
                    {periods.map((p) =>
                      p.categories.filter((c) => !single(c)).map((c, i) => (
                        <Fragment key={c.id}>
                          {c.activities.map((a, j) => (
                            <th key={a.id} scope="col" className={`${edge(j === 0, i)} max-w-32 px-2 py-1.5 text-right text-xs font-semibold`}>
                              <Link to={`/grupos/${section.id}/calificar/${a.id}`} className="underline">
                                {a.name}
                              </Link>
                              {!a.published && <span className="block font-normal text-ink-muted">sin publicar</span>}
                            </th>
                          ))}
                          <th scope="col" className={`${edge(c.activities.length === 0, i)} px-2 py-1.5 text-right text-xs font-semibold`}>
                            {c.name}
                          </th>
                        </Fragment>
                      )),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {book.rows.map((r) => (
                    <tr key={r.enrollmentId} className="border-b border-rule last:border-b-0">
                      <th scope="row" className={`${STICKY} px-3 py-2 text-left font-semibold`}>
                        <span className="block">{displayName(r.name)}</span>
                        <span className="block text-xs font-normal text-ink-muted">{r.code}</span>
                      </th>
                      {periods.map((p) => (
                        <Fragment key={p.id}>
                          {p.categories.map((c, i) =>
                            single(c) ? (
                              <td key={c.id} className={`${i === 0 ? PERIOD_EDGE : CATEGORY_EDGE} px-2 py-2 text-right`}>
                                <Grade fixed={r.activities[c.activities[0].id] ?? null} />
                              </td>
                            ) : (
                            <Fragment key={c.id}>
                              {c.activities.map((a, j) => (
                                <td key={a.id} className={`${edge(j === 0, i)} px-2 py-2 text-right`}>
                                  <Grade fixed={r.activities[a.id] ?? null} exempt={r.exempt.includes(a.id)} />
                                </td>
                              ))}
                              <td className={`${edge(c.activities.length === 0, i)} px-2 py-2 text-right font-semibold`}>
                                <Grade fixed={r.categories[c.id]?.grade ?? null} incomplete={!r.categories[c.id]?.complete} />
                              </td>
                            </Fragment>
                            ),
                          )}
                          <td className={`${CATEGORY_EDGE} px-2 py-2 text-right font-semibold`}>
                            <Grade fixed={r.periods[p.id]?.grade ?? null} incomplete={!r.periods[p.id]?.complete} />
                          </td>
                        </Fragment>
                      ))}
                      <td className={`${PERIOD_EDGE} px-3 py-2 text-right font-semibold`}>
                        {formatGrade(r.current.points)}
                        <span className="block text-xs font-normal whitespace-nowrap text-ink-muted">
                          {r.current.evaluatedPercent}
                          {NBSP}% evaluado
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.bonus > 0 ? `+${formatBonus(r.bonus)}` : <span className="text-ink-muted">—</span>}
                      </td>
                      <td className="px-3 py-2 text-right text-base font-semibold">
                        <Grade fixed={r.final.grade} incomplete={!r.final.complete} />
                        {r.attendance.failed && (
                          <span className="block text-xs font-semibold whitespace-nowrap text-alert">
                            pérdida por inasistencia ({r.attendance.unexcused}/{r.attendance.planned})
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-ink-muted">
              — sin nota · * faltan notas: lo que falta cuenta como 0 en el grupo, el corte y la definitiva · no cuenta: el grupo
              se promedia sin esa actividad para ese estudiante.
            </p>
          </>
        )}
      </SectionShell>
    </>
  );
}
