import { env } from "cloudflare:workers";
import type { ReactNode } from "react";
import { Link } from "react-router";

import type { Route } from "./+types/inicio";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { formatShortDate } from "~/lib/dates";
import { displayName } from "~/lib/display-name";
import { can } from "~/lib/permissions";
import { formatPercent } from "~/lib/plan/weights";
import { listMyAssisting } from "~/services/assistants.server";
import { todayInColombia } from "~/services/attendance.server";
import { listMySections } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Tus grupos · GradesManager" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  // Only verified emails get a session (sign-in rejects the rest).
  const db = getDb(env.DB);
  const person = { email: user.email, emailVerified: true };
  const today = todayInColombia();
  const [sections, assisting] = await Promise.all([listMySections(db, actor, person, { today }), listMyAssisting(db, person)]);
  return {
    name: user.name || user.email,
    email: user.email,
    canAdminister: can(actor, "manageTeachers"),
    isTeacher: actor.isTeacher,
    today,
    teaching: sections.teaching,
    enrolled: sections.enrolled,
    assisting,
  };
}

const OUTLINE_BUTTON =
  "inline-flex h-10 items-center rounded-md border border-rule-strong bg-panel px-4 text-sm font-semibold text-ink no-underline hover:bg-subtle";
// The ficha's one link is stretched over the whole ficha, so any part of it opens the section.
const STRETCHED = "after:absolute after:inset-0 after:rounded-lg after:content-['']";
const OPEN_BUTTON = `${STRETCHED} inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-semibold text-on-accent no-underline hover:bg-accent-hover`;

type Identity = { subjectCode: string; subjectName: string; sectionNumber: string; termCode: string };

/** The top of a ficha: the code line in tracked capitals and the subject in small caps. */
function Title({ s, showTerm }: { s: Identity; showTerm: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold tracking-[0.08em] text-accent">
        {s.subjectCode} · GRUPO {s.sectionNumber}
        {showTerm && ` · ${s.termCode}`}
      </p>
      <h3 className="mt-1 font-serif text-[1.375rem] leading-snug font-semibold tracking-[0.01em] text-balance [font-variant-caps:small-caps] sm:text-2xl">
        {displayName(s.subjectName)}
      </h3>
    </div>
  );
}

function Ficha({ children }: { children: ReactNode }) {
  return (
    <li className="relative overflow-hidden rounded-lg border border-rule bg-panel transition-colors hover:border-rule-strong">{children}</li>
  );
}

function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

function Fact({ label, children, tone }: { label: string; children: ReactNode; tone?: "alert" | "muted" }) {
  return (
    <div className="min-w-0 border-r border-rule px-3 py-3 last:border-r-0 sm:px-6">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd
        className={`mt-0.5 font-semibold whitespace-nowrap ${tone === "muted" ? "text-base text-ink-muted" : "text-lg sm:text-xl"} ${tone === "alert" ? "text-alert" : ""}`}
      >
        {children}
      </dd>
    </div>
  );
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-3 font-serif text-xl font-semibold">{title}</h2>}
      <ul className="grid gap-5 lg:grid-cols-2">{children}</ul>
    </section>
  );
}

export default function Inicio({ loaderData }: Route.ComponentProps) {
  const { name, email, canAdminister, isTeacher, today, teaching, enrolled, assisting } = loaderData;
  const nothing = !canAdminister && !isTeacher && enrolled.length === 0 && assisting.length === 0;
  const all = [...(isTeacher ? teaching : []), ...assisting, ...enrolled];
  const terms = [...new Set(all.map((s) => s.termCode))];
  const showTerm = terms.length > 1;
  // Name the kinds only when there is more than one on the page.
  const kinds = [isTeacher && teaching.length > 0, assisting.length > 0, enrolled.length > 0].filter(Boolean).length;
  const studentOnly = !isTeacher && assisting.length === 0;

  return (
    <>
      <SiteHeader signedInName={name} wide />
      <main className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-10">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-6">
          <div>
            <h1 className="font-serif text-[2rem] leading-tight font-semibold tracking-[-0.01em] sm:text-[2.125rem]">
              {studentOnly ? "Tus materias" : "Tus grupos"}
            </h1>
            {all.length > 0 && (
              <p className="mt-1 text-ink-muted">
                {terms.length === 1 ? `Periodo ${terms[0]}` : `Periodos ${terms.join(", ")}`} · {all.length}{" "}
                {studentOnly ? (all.length === 1 ? "materia" : "materias") : all.length === 1 ? "grupo" : "grupos"}
              </p>
            )}
          </div>
          {(canAdminister || isTeacher) && (
            <div className="flex flex-wrap gap-2">
              {canAdminister && (
                <Link to="/admin/docentes" className={OUTLINE_BUTTON}>
                  Administración
                </Link>
              )}
              {isTeacher && (
                <Link to="/grupos/nuevo" className={OUTLINE_BUTTON}>
                  Cargar grupos (MATR43)
                </Link>
              )}
            </div>
          )}
        </div>

        <div className="space-y-10">
        {isTeacher && teaching.length > 0 && (
          <Group title={kinds > 1 ? "Grupos que dictas" : undefined}>
            {teaching.map((s) => {
              const plan = s.planTotal ?? 0;
              return (
                <Ficha key={s.id}>
                  <div className="flex items-start justify-between gap-4 border-b border-rule px-4 pt-4 pb-4 sm:px-6 sm:pt-5">
                    <Title s={s} showTerm={showTerm} />
                    <Link to={`/grupos/${s.id}/sabana`} className={OPEN_BUTTON}>
                      Abrir
                      <span className="sr-only">
                        {" "}
                        {s.subjectName} grupo {s.sectionNumber}
                      </span>
                      <Arrow />
                    </Link>
                  </div>
                  <dl className="grid grid-cols-[1fr_1fr_1.5fr] sm:grid-cols-3">
                    <Fact label="Estudiantes">{s.students}</Fact>
                    <Fact label="Plan" tone={plan === 10000 ? undefined : "alert"}>
                      {formatPercent(plan)}
                      {plan !== 10000 && <span className="sr-only"> (debe sumar 100 %)</span>}
                    </Fact>
                    <Fact label="Próxima sesión" tone={s.nextSession ? undefined : "muted"}>
                      {!s.nextSession ? "Sin sesiones" : s.nextSession === today ? "Hoy" : formatShortDate(s.nextSession)}
                    </Fact>
                  </dl>
                </Ficha>
              );
            })}
          </Group>
        )}

        {isTeacher && teaching.length === 0 && (
          <div className="max-w-2xl rounded-lg border border-rule bg-panel px-6 py-6">
            <h2 className="font-serif text-xl font-semibold">Aún no dictas ningún grupo</h2>
            <p className="mt-2 text-ink-muted">
              Créalos subiendo el reporte MATR43 del sistema académico con «Cargar grupos (MATR43)».
            </p>
          </div>
        )}

        {assisting.length > 0 && (
          <Group title={kinds > 1 ? "Grupos donde eres monitor" : undefined}>
            {assisting.map((s) => (
              <Ficha key={s.id}>
                <div className="border-b border-rule px-4 pt-4 pb-4 sm:px-6 sm:pt-5">
                  <Title s={s} showTerm={showTerm} />
                </div>
                <div className="px-4 py-3 sm:px-6">
                  {s.activities.length === 0 ? (
                    <p className="text-sm text-ink-muted">Sin actividades por calificar.</p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {s.activities.map((a) => (
                        <li key={a.id}>
                          <Link to={`/grupos/${s.id}/calificar/${a.id}`} className={OUTLINE_BUTTON.replace("h-10", "h-9")}>
                            Calificar {a.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Ficha>
            ))}
          </Group>
        )}

        {enrolled.length > 0 && (
          <Group title={kinds > 1 ? "Grupos donde estás inscrito" : undefined}>
            {enrolled.map((s) => (
              <Ficha key={s.id}>
                <div className="flex items-start justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
                  <div className="min-w-0">
                    <Title s={s} showTerm={showTerm} />
                    {(s.teacherName || s.withdrawn) && (
                      <p className="mt-1 text-sm text-ink-muted">
                        {[s.teacherName && displayName(s.teacherName), s.withdrawn && "ya no estás en la lista"].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  <Link to={`/grupos/${s.id}/notas`} className={OPEN_BUTTON}>
                    Ver notas
                    <span className="sr-only"> de {s.subjectName}</span>
                    <Arrow />
                  </Link>
                </div>
              </Ficha>
            ))}
          </Group>
        )}

        {nothing && (
          <div className="max-w-2xl space-y-3 rounded-lg border border-rule bg-panel px-6 py-6">
            <h2 className="font-serif text-xl font-semibold">No estás inscrito en ningún grupo</h2>
            <p>Cuando un docente cargue la lista de clase de su grupo con tu correo, el grupo aparece aquí.</p>
            <p className="text-ink-muted">
              Entraste como <span className="font-semibold text-ink">{email}</span>. Si tu docente usó otro correo, por ejemplo el
              institucional, sal y entra con esa cuenta.
            </p>
          </div>
        )}
        </div>
      </main>
      <SiteFooter wide />
    </>
  );
}
