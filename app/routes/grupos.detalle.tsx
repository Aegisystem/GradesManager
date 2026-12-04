import { env } from "cloudflare:workers";
import { data, Link, redirect } from "react-router";

import type { Route } from "./+types/grupos.detalle";
import { BackLink } from "~/components/back-link";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { Forbidden } from "~/services/forbidden";
import { getSectionRoster, sectionRoleOf } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Grupo · GradesManager" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  const person = { email: user.email, emailVerified: true };
  let roster: Awaited<ReturnType<typeof getSectionRoster>>;
  try {
    roster = await getSectionRoster(db, actor, person, params.sectionId);
  } catch (error) {
    if (!(error instanceof Forbidden)) throw error;
    // A student who opens the section's address lands on their own grades.
    if ((await sectionRoleOf(db, person, params.sectionId)) === "student") throw redirect(`/grupos/${params.sectionId}/notas`);
    throw NOT_FOUND();
  }
  if (!roster) throw NOT_FOUND();
  return { name: user.name || user.email, ...roster };
}

export default function Grupo({ loaderData }: Route.ComponentProps) {
  const { section, students } = loaderData;
  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to="/inicio">Tus grupos</BackLink>
        <Placard
          tone="red"
          route={section.subjectCode}
          suffix={`GR ${section.sectionNumber}`}
          destination={section.subjectName}
          headingLevel={1}
          enter
        >
          <p>
            Periodo {section.termCode} · {students.length} {students.length === 1 ? "estudiante" : "estudiantes"} en la lista de clase
          </p>
          <p className="flex flex-wrap gap-x-6">
            <Link to={`/grupos/${section.id}/plan`} className="inline-flex min-h-11 items-center font-semibold underline">
              Plan de evaluación
            </Link>
            <Link to={`/grupos/${section.id}/sabana`} className="inline-flex min-h-11 items-center font-semibold underline">
              Sábana de notas
            </Link>
            <Link to={`/grupos/${section.id}/historial`} className="inline-flex min-h-11 items-center font-semibold underline">
              Historial
            </Link>
          </p>
        </Placard>

        <section className="mt-8 space-y-3" aria-labelledby="lista">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="lista" className="text-xl font-bold">
              Lista de clase
            </h2>
            <Link to={`/grupos/${section.id}/lista`} className="inline-flex min-h-11 items-center text-sm font-semibold underline">
              Actualizar desde la MATR43
            </Link>
          </div>
          <div className="overflow-x-auto border border-rule" role="region" aria-labelledby="lista" tabIndex={0}>
            <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule-strong">
                  <th scope="col" className="px-3 py-2 font-semibold">#</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Código</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Nombre</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Correo</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s, i) => (
                  <tr key={s.code} className="border-b border-rule last:border-b-0">
                    <td className="px-3 py-2 text-ink-muted">{i + 1}</td>
                    <td className="px-3 py-2">{s.code}</td>
                    <td className="px-3 py-2">{s.name}</td>
                    <td className="px-3 py-2 break-all">{s.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
