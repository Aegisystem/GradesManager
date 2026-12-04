import { env } from "cloudflare:workers";
import { data } from "react-router";

import type { Route } from "./+types/grupos.notas";
import { BackLink } from "~/components/back-link";
import { ExportButtons } from "~/components/export-buttons";
import { Panel } from "~/components/panel";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { displayName } from "~/lib/display-name";
import { studentDoc } from "~/lib/export/document";
import { formatDay, formatMoment } from "~/lib/dates";
import { HistoryEntry } from "~/components/history-entry";
import { formatBonus, formatGrade } from "~/lib/grades/grade-input";
import { formatPercent } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import { getMyGrades } from "~/services/publishing.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Tus notas · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Tus notas · GradesManager" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  try {
    // getMyGrades checks that this person is on the section's roster; only published activities come back.
    const mine = await getMyGrades({ db, actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId });
    const section = await getSectionHeader(db, params.sectionId);
    if (!section) throw NOT_FOUND();
    return {
      name: user.name || user.email,
      section,
      withdrawn: mine.withdrawn,
      current: mine.current,
      attendance: mine.attendance,
      bonus: mine.bonus.map(({ createdAt, ...b }) => ({ ...b, day: formatDay(createdAt) })),
      // Their own grade entries and every plan change, with times formatted here like every date on this page.
      history: mine.history.map(({ createdAt, ...e }) => ({ ...e, when: formatMoment(createdAt), day: formatDay(createdAt) })),
      // Dates are formatted here so the server and the browser render the same text.
      activities: mine.activities.map(({ publishedAt, ...a }) => ({ ...a, publishedOn: publishedAt ? formatDay(publishedAt) : null })),
    };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

type Activity = Route.ComponentProps["loaderData"]["activities"][number];

// Keeps "%" on the same line as its number, as formatPercent does.
const NBSP = "\u00a0";

export default function TusNotas({ loaderData }: Route.ComponentProps) {
  const { section, activities, withdrawn, current, history, bonus, attendance } = loaderData;
  const planChanges = history.filter((e) => e.kind === "plan-change");
  // "Needed to pass" is for students still on the roster, once something is published.
  const showNeeded = activities.length > 0 && !withdrawn;
  // Activities arrive ordered by period, so consecutive runs form each period's route.
  const periods: { id: string; name: string; activities: Activity[] }[] = [];
  for (const a of activities) {
    const last = periods.at(-1);
    if (last?.id === a.periodId) last.activities.push(a);
    else periods.push({ id: a.periodId, name: a.period, activities: [a] });
  }

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="route mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to="/inicio">Tus grupos</BackLink>
        <Panel
          code={section.subjectCode}
          suffix={`GRUPO ${section.sectionNumber} · ${section.termCode}`}
          title={displayName(section.subjectName)}
          headingLevel={1}
        >
          {section.teacherName && <p>Docente: {displayName(section.teacherName)}</p>}
          {section.closedAt && <p className="font-semibold">Tu docente cerró este grupo: estas son tus notas finales.</p>}
          {attendance.planned > 0 && (
            <p className={attendance.failed || attendance.alert ? "font-semibold text-alert" : ""}>
              {attendance.unexcused} de {attendance.allowed} inasistencias permitidas
              {attendance.excused > 0 ? ` (más ${attendance.excused} justificada${attendance.excused === 1 ? "" : "s"})` : ""}.
              {attendance.failed
                ? " Superaste el 20 %: pérdida por inasistencia, aunque tu nota sea aprobatoria."
                : attendance.alert
                  ? " Cuidado: ya llevas el 15 % o más de las sesiones."
                  : ""}
            </p>
          )}
          {withdrawn && (
            <p className="font-semibold">Ya no estás en la lista de clase de este grupo. Tus notas publicadas siguen aquí.</p>
          )}
          {activities.length === 0 ? (
            <p>
              Tu docente aún no ha publicado notas en este grupo. Cuando publique una actividad, aparece aquí con tu nota,
              el detalle por criterio y su observación.
            </p>
          ) : (
            <>
              {/* Current Grade: points accumulated toward 5.0 from what is published (ADR 0004). */}
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-semibold">Acumulado</span>
                <span className="text-[1.75rem] leading-none font-semibold">{formatGrade(current.points)}</span>
                <span className="text-ink-muted">de 5,00 · {current.evaluatedPercent}{NBSP}% evaluado</span>
                {attendance.failed && <span className="font-semibold text-alert">· pérdida por inasistencia</span>}
              </p>
              {showNeeded && current.needed.state === "reached" && <p className="font-semibold">Ya alcanzaste 3,00 con lo evaluado.</p>}
              {showNeeded && current.needed.state === "unreachable" && (
                <p className="font-semibold">Con lo evaluado hasta ahora ya no es posible llegar a 3,00.</p>
              )}
              {showNeeded && current.needed.state === "unknown" && (
                <p>Tu docente está ajustando el plan de evaluación. Lo que necesitas para pasar aparece cuando el plan sume 100{NBSP}%.</p>
              )}
              <p className="text-ink-muted">Solo tú ves estas notas. Toca una actividad para ver cómo se calculó.</p>
              {/* Students take their own grades as data only: the PDF, which reads like an official record, is the teacher's. */}
              <ExportButtons
                what="tus notas"
                formats={["excel"]}
                align="start"
                make={() => studentDoc({ name: loaderData.name, current, attendance, bonus, activities }, section)}
              />
            </>
          )}
        </Panel>

        {/* The next stop: the one reserved use of blue, for what is next for this student. */}
        {showNeeded && current.needed.state === "needs" && (
          <div className="mt-6">
            <Panel
              accent
              figure={formatGrade(current.needed.average)}
              title={`Para pasar: promedio en el ${current.openPercent}${NBSP}% que falta`}
            >
              <p>
                Si sacas {formatGrade(current.needed.average)} o más en cada actividad que falta, tu definitiva llega al menos a
                3,00. Es un promedio según el peso de cada actividad.
              </p>
            </Panel>
          </div>
        )}

        {bonus.length > 0 && (
          <section aria-labelledby="puntos" className="mt-10">
            <h2 id="puntos" className="font-serif text-xl font-semibold sm:text-2xl">
              Puntos ganados
            </h2>
            <p className="mt-1 text-sm text-ink-muted">Se suman a tu definitiva, que nunca pasa de 5,00. Ya están en tu acumulado.</p>
            <ul className="mt-3 border-t border-rule">
              {bonus.map((b) => (
                <li key={b.id} className="flex items-baseline justify-between gap-4 border-b border-rule py-3">
                  <span>
                    {b.reason}
                    <span className="block text-sm text-ink-muted">{b.day}</span>
                  </span>
                  <span className="shrink-0 text-xl font-semibold">+{formatBonus(b.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {planChanges.length > 0 && (
          <section aria-labelledby="cambios-plan" className="mt-10">
            <h2 id="cambios-plan" className="font-serif text-xl font-semibold sm:text-2xl">
              Cambios del plan
            </h2>
            <ul className="mt-3 border-t border-rule">
              {planChanges.map((e) => (
                <HistoryEntry key={e.id} entry={e} />
              ))}
            </ul>
          </section>
        )}

        {periods.map((period) => (
          <section key={period.id} aria-labelledby={`corte-${period.id}`} className="mt-10">
            <h2 id={`corte-${period.id}`} className="font-serif text-xl font-semibold sm:text-2xl">
              {period.name}
            </h2>
            {/* The route: a straight line from the first stop to the last, one fixed-size stop per published activity. */}
            <ol className="mt-3 ml-1.5">
              {period.activities.map((a) => (
                <Stop key={a.id} activity={a} entries={history.filter((e) => e.activityId === a.id && e.kind !== "plan-change")} />
              ))}
            </ol>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}

// The stop sits 22px down and is 11px square, so the line meets its centre 27.5px down.
const LINE =
  "before:absolute before:inset-y-0 before:left-0 before:border-l before:border-rule-strong first:before:top-[27.5px] last:before:bottom-auto last:before:h-[27.5px] only:before:hidden";

type Entry = Route.ComponentProps["loaderData"]["history"][number];

function Stop({ activity: a, entries }: { activity: Activity; entries: Entry[] }) {
  // Entries arrive newest first; the latest amendment dates the "modificada" label.
  const amended = entries.find((e) => e.kind === "amendment");
  const graded = a.grade.state === "graded";
  const exempt = a.grade.state === "exempt";
  const reason = a.grade.state === "graded" ? a.grade.reason : undefined;
  return (
    <li className={`route-stop relative pl-5 text-ink sm:pl-6 ${LINE}`}>
      {/* A filled stop is graded; a hollow one is still pending; a dashed one does not count. */}
      <span
        aria-hidden="true"
        className={`absolute top-[22px] -left-[5px] z-10 size-[11px] rounded-full border ${graded ? "border-ink bg-ink" : exempt ? "border-dashed border-ink-muted bg-ground" : "border-ink bg-ground"}`}
      />
      {/* One stop open at a time: the rest of the route steps back (app.css, .route). */}
      <details name="paradas" className="group border-b border-rule">
        <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block font-semibold">{a.name}</span>
            <span className="block text-sm text-ink-muted">
              {a.standaloneWeight !== null ? `${formatPercent(a.standaloneWeight)} de la nota` : a.category} ·{" "}
              <span className="font-semibold text-ink underline group-open:hidden">Ver detalle</span>
              <span className="hidden font-semibold text-ink underline group-open:inline">Ocultar detalle</span>
            </span>
            {amended && <span className="block text-xs font-semibold text-ink-muted">Modificada el {amended.day}</span>}
          </span>
          <span className="shrink-0 text-right">
            {a.grade.state === "graded" ? (
              <span className="block text-[1.75rem] leading-none font-semibold">
                {formatGrade(a.grade.fixed)}
              </span>
            ) : exempt ? (
              <span className="block text-sm leading-tight font-semibold text-ink-muted">
                No cuenta
                <span className="block text-xs">para tu promedio</span>
              </span>
            ) : (
              <span className="block font-semibold text-ink-muted">Pendiente</span>
            )}
            {reason && (
              <span className="mt-1 block text-xs font-semibold text-ink-muted">
                {reason === "late" ? "Entrega tarde" : "No entregó"}
              </span>
            )}

          </span>
        </summary>

        <div className="space-y-4 pb-5">
          {reason === "not-submitted" && <p className="font-semibold">No entregaste esta actividad, así que tu nota es 0.</p>}
          {reason === "late" && (
            <p className="font-semibold">Esta actividad exige entrega a tiempo y la entregaste tarde, así que tu nota es 0.</p>
          )}
          {exempt && (
            <p className="font-semibold">
              Esta actividad no cuenta para tu promedio de {a.category}: tu promedio se saca con las demás actividades del grupo.
            </p>
          )}
          {!graded && !exempt && <p>Tu docente aún no te ha puesto nota en esta actividad.</p>}

          <div>
            <h3 className="text-sm font-semibold">Rúbrica</h3>
            <dl className="mt-1 border-t border-rule">
              {a.criteria.map((c) => (
                <div key={c.id} className="flex items-baseline justify-between gap-4 border-b border-rule py-2">
                  <dt className="min-w-0">
                    {c.name} <span className="text-sm text-ink-muted">· {formatPercent(c.weight)}</span>
                  </dt>
                  <dd className="shrink-0 font-semibold">
                    {/* An empty criterion counts as 0 once anything is graded (ADR 0003). */}
                    {c.empty && <span className="mr-1.5 text-sm font-normal text-ink-muted">sin nota ·</span>}
                    {c.shown}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {entries.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Cambios en esta nota</h3>
              <ul className="mt-1 border-t border-rule">
                {entries.map((e) => (
                  <HistoryEntry key={e.id} entry={e} />
                ))}
              </ul>
            </div>
          )}

          {a.feedback && (
            <div>
              <h3 className="text-sm font-semibold">Observación del docente</h3>
              <p className="mt-1 whitespace-pre-line">{a.feedback}</p>
            </div>
          )}

          <p className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            {a.briefUrl && (
              <a
                href={a.briefUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center font-semibold underline"
              >
                Abrir el enunciado
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            )}
            {a.publishedOn && <span className="text-sm text-ink-muted">Publicada el {a.publishedOn}</span>}
          </p>
        </div>
      </details>
    </li>
  );
}
