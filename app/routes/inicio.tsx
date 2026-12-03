import { Link } from "react-router";

import type { Route } from "./+types/inicio";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { can } from "~/lib/permissions";
import { requireSignedIn } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Tus grupos · GradesManager" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  return {
    name: user.name || user.email,
    email: user.email,
    canAdminister: can(actor, "manageTeachers"),
    isTeacher: actor.isTeacher,
    // Sections arrive with #6 (MATR43 import); until then nobody has one.
    sections: [] as { id: string }[],
  };
}

export default function Inicio({ loaderData }: Route.ComponentProps) {
  const { name, email, canAdminister, isTeacher, sections } = loaderData;
  return (
    <>
      <SiteHeader signedInName={name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <h1 className="text-2xl font-extrabold [font-stretch:90%] sm:text-3xl">Tus grupos</h1>

        <div className="mt-6 space-y-6">
          {canAdminister && (
            <Placard tone="green" route="ADMIN" destination="Docentes y periodos académicos" enter>
              <p>Invita a los docentes y crea los periodos académicos.</p>
              <p className="flex flex-wrap gap-x-6 gap-y-1 font-semibold">
                <Link to="/admin/docentes" className="inline-flex min-h-11 items-center underline">
                  Docentes
                </Link>
                <Link to="/admin/periodos" className="inline-flex min-h-11 items-center underline">
                  Periodos
                </Link>
              </p>
            </Placard>
          )}

          {isTeacher && (
            <Placard tone="red" route="DOCENTE" destination="Aún no dictas ningún grupo" enter={!canAdminister}>
              <p>
                En la próxima versión crearás tus grupos cargando la lista de clase (MATR43) del
                sistema académico.
              </p>
            </Placard>
          )}

          {sections.length === 0 && !canAdminister && !isTeacher && (
            <Placard
              tone="blank"
              route="SIN RUTA"
              destination="No estás inscrito en ningún grupo"
              enter
            >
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
