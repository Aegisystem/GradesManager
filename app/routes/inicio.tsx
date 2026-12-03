import { env } from "cloudflare:workers";
import { Link } from "react-router";

import type { Route } from "./+types/inicio";
import { Placard } from "~/components/placard";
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

const LINK = "inline-flex min-h-11 items-center font-semibold underline";

export default function Inicio({ loaderData }: Route.ComponentProps) {
  const { name, email, canAdminister, isTeacher, teaching, enrolled, assisting } = loaderData;
  const nothing = !canAdminister && !isTeacher && enrolled.length === 0 && assisting.length === 0;
  // Only the first placard on the page drops in.
  let first = true;
  const enter = () => {
    const value = first;
    first = false;
    return value;
  };

  return (
    <>
      <SiteHeader signedInName={name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <h1 className="text-2xl font-extrabold [font-stretch:90%] sm:text-3xl">Tus grupos</h1>

        <div className="mt-6 space-y-6">
          {enrolled.map((s) => (
            <Placard
              key={s.id}
              tone="red"
              route={s.subjectCode}
              suffix={`GR ${s.sectionNumber}`}
              destination={s.subjectName}
              enter={enter()}
            >
              <p>
                Periodo {s.termCode}
                {s.teacherName ? ` · Docente: ${s.teacherName}` : ""}
              </p>
              {s.withdrawn && <p className="font-semibold">Ya no estás en la lista de clase. Tus notas publicadas siguen disponibles.</p>}
              <p>
                <Link to={`/grupos/${s.id}/notas`} className={LINK}>
                  Ver tus notas
                </Link>
              </p>
            </Placard>
          ))}

          {assisting.map((s) => (
            <Placard
              key={`monitor-${s.id}`}
              tone="red"
              route={s.subjectCode}
              suffix={`GR ${s.sectionNumber}`}
              destination={s.subjectName}
              enter={enter()}
            >
              <p>Periodo {s.termCode} · eres monitor</p>
              {s.activities.length === 0 ? (
                <p className="text-ink-muted">No tienes actividades por calificar en este grupo.</p>
              ) : (
                <p className="flex flex-wrap gap-x-6">
                  {s.activities.map((a) => (
                    <Link key={a.id} to={`/grupos/${s.id}/calificar/${a.id}`} className={LINK}>
                      Calificar {a.name}
                    </Link>
                  ))}
                </p>
              )}
            </Placard>
          ))}

          {isTeacher && (
            <>
              {teaching.map((s) => (
                <Placard
                  key={s.id}
                  tone="red"
                  route={s.subjectCode}
                  suffix={`GR ${s.sectionNumber}`}
                  destination={s.subjectName}
                  enter={enter()}
                >
                  <p>
                    Periodo {s.termCode} · {s.students} {s.students === 1 ? "estudiante" : "estudiantes"} · lo dictas tú
                  </p>
                  <p className="flex flex-wrap gap-x-6">
                    <Link to={`/grupos/${s.id}`} className={LINK}>
                      Lista de clase
                    </Link>
                    <Link to={`/grupos/${s.id}/plan`} className={LINK}>
                      Plan de evaluación
                    </Link>
                    <Link to={`/grupos/${s.id}/sabana`} className={LINK}>
                      Sábana de notas
                    </Link>
                  </p>
                </Placard>
              ))}
              <Placard
                tone="blank"
                route="DOCENTE"
                destination={teaching.length === 0 ? "Aún no dictas ningún grupo" : "Cargar más grupos"}
                enter={enter()}
              >
                <p>Crea tus grupos subiendo el reporte MATR43 del sistema académico.</p>
                <p>
                  <Link to="/grupos/nuevo" className={LINK}>
                    Cargar lista de clase (MATR43)
                  </Link>
                </p>
              </Placard>
            </>
          )}

          {canAdminister && (
            <Placard tone="green" route="ADMIN" destination="Docentes y periodos académicos" enter={enter()}>
              <p>Invita a los docentes y crea los periodos académicos.</p>
              <p className="flex flex-wrap gap-x-6 gap-y-1">
                <Link to="/admin/docentes" className={LINK}>
                  Docentes
                </Link>
                <Link to="/admin/periodos" className={LINK}>
                  Periodos
                </Link>
              </p>
            </Placard>
          )}

          {nothing && (
            <Placard tone="blank" route="SIN RUTA" destination="No estás inscrito en ningún grupo" enter={enter()}>
              <p>
                Cuando un docente cargue la lista de clase de su grupo con tu correo, el grupo aparece
                aquí.
              </p>
              <p className="text-ink-muted">
                Entraste como <span className="font-semibold text-ink">{email}</span>. Si tu docente
                usó otro correo, por ejemplo el institucional, sal y entra con esa cuenta.
              </p>
            </Placard>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
