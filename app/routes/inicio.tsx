import { env } from "cloudflare:workers";
import { Link } from "react-router";

import type { Route } from "./+types/inicio";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { can } from "~/lib/permissions";
import { listMyAssisting } from "~/services/assistants.server";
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
  const [sections, assisting] = await Promise.all([listMySections(db, actor, person), listMyAssisting(db, person)]);
  return {
    name: user.name || user.email,
    email: user.email,
    canAdminister: can(actor, "manageTeachers"),
    isTeacher: actor.isTeacher,
    teaching: sections.teaching,
    enrolled: sections.enrolled,
    assisting,
  };
}

/** One section per line: what it is on the left, where to go on the right. */
const ROW = "flex flex-col gap-x-6 gap-y-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between";
const LINKS = "flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold";

function SectionName({ s }: { s: { subjectName: string; subjectCode: string; sectionNumber: string } }) {
  return (
    <>
      <span className="font-semibold">{s.subjectName}</span>{" "}
      <span className="text-sm whitespace-nowrap text-ink-muted">
        {s.subjectCode} · GR {s.sectionNumber}
      </span>
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-sm font-semibold text-ink-muted">{title}</h2>
      <ul className="divide-y divide-rule rounded-md border border-rule">{children}</ul>
    </section>
  );
}

export default function Inicio({ loaderData }: Route.ComponentProps) {
  const { name, email, canAdminister, isTeacher, teaching, enrolled, assisting } = loaderData;
  const nothing = !canAdminister && !isTeacher && enrolled.length === 0 && assisting.length === 0;

  return (
    <>
      <SiteHeader signedInName={name} wide />
      <main className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-10">
        <div className="max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-4">
          <h1 className="text-2xl font-semibold">Tus grupos</h1>
          <div className="flex flex-wrap gap-2">
            {canAdminister && (
              <Link to="/admin/docentes" className="inline-flex h-9 items-center rounded-md border border-rule-strong bg-panel px-3 text-sm font-semibold text-ink no-underline hover:bg-subtle">
                Administración
              </Link>
            )}
            {isTeacher && (
              <Link to="/grupos/nuevo" className="inline-flex h-9 items-center rounded-md border border-rule-strong bg-panel px-3 text-sm font-semibold text-ink no-underline hover:bg-subtle">
                Cargar grupos (MATR43)
              </Link>
            )}
          </div>
        </div>

        {isTeacher && teaching.length > 0 && (
          <Group title="Grupos que dictas">
            {teaching.map((s) => (
              <li key={s.id} className={ROW}>
                <p>
                  <SectionName s={s} />
                  <span className="block text-sm text-ink-muted">
                    {s.termCode} · {s.students} {s.students === 1 ? "estudiante" : "estudiantes"}
                  </span>
                </p>
                <p className={LINKS}>
                  <Link to={`/grupos/${s.id}/sabana`}>Sábana</Link>
                  <Link to={`/grupos/${s.id}/plan`}>Plan</Link>
                  <Link to={`/grupos/${s.id}/asistencia`}>Asistencia</Link>
                  <Link to={`/grupos/${s.id}`}>Lista</Link>
                </p>
              </li>
            ))}
          </Group>
        )}

        {isTeacher && teaching.length === 0 && (
          <p className="mt-8 text-ink-muted">
            Aún no dictas ningún grupo. Créalos subiendo el reporte MATR43 del sistema académico con «Cargar grupos (MATR43)».
          </p>
        )}

        {assisting.length > 0 && (
          <Group title="Grupos donde eres monitor">
            {assisting.map((s) => (
              <li key={s.id} className={ROW}>
                <p>
                  <SectionName s={s} />
                  <span className="block text-sm text-ink-muted">{s.termCode}</span>
                </p>
                {s.activities.length === 0 ? (
                  <p className="text-sm text-ink-muted">Sin actividades por calificar.</p>
                ) : (
                  <p className={LINKS}>
                    {s.activities.map((a) => (
                      <Link key={a.id} to={`/grupos/${s.id}/calificar/${a.id}`}>
                        Calificar {a.name}
                      </Link>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </Group>
        )}

        {enrolled.length > 0 && (
          <Group title={isTeacher || assisting.length > 0 ? "Grupos donde estás inscrito" : "Tus materias"}>
            {enrolled.map((s) => (
              <li key={s.id}>
                <Link to={`/grupos/${s.id}/notas`} className={`${ROW} text-ink no-underline hover:bg-subtle`}>
                  <p>
                    <SectionName s={s} />
                    <span className="block text-sm text-ink-muted">
                      {s.termCode}
                      {s.teacherName ? ` · ${s.teacherName}` : ""}
                      {s.withdrawn ? " · ya no estás en la lista" : ""}
                    </span>
                  </p>
                  <span className="text-sm font-semibold text-accent">Ver tus notas</span>
                </Link>
              </li>
            ))}
          </Group>
        )}

        {nothing && (
          <section className="mt-8 max-w-2xl space-y-3">
            <h2 className="text-lg font-semibold">No estás inscrito en ningún grupo</h2>
            <p>Cuando un docente cargue la lista de clase de su grupo con tu correo, el grupo aparece aquí.</p>
            <p className="text-ink-muted">
              Entraste como <span className="font-semibold text-ink">{email}</span>. Si tu docente usó otro correo, por ejemplo el
              institucional, sal y entra con esa cuenta.
            </p>
          </section>
        )}
        </div>
      </main>
      <SiteFooter wide />
    </>
  );
}
