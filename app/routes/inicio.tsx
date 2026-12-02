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
    // Sections arrive with #6 (MATR43 import); until then nobody has one.
    sections: [] as { id: string }[],
  };
}

export default function Inicio({ loaderData }: Route.ComponentProps) {
  const { name, email, canAdminister, sections } = loaderData;
  return (
    <>
      <SiteHeader signedInName={name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <h1 className="text-2xl font-extrabold [font-stretch:90%] sm:text-3xl">Tus grupos</h1>

        <div className="mt-6 space-y-6">
          {canAdminister && (
            <Placard tone="green" route="ADMIN" destination="Docentes y periodos académicos" enter>
              <p>
                Desde aquí invitarás docentes y crearás los periodos académicos. Esta parte llega en
                la próxima versión.
              </p>
            </Placard>
          )}

          {sections.length === 0 && (
            <Placard
              tone="blank"
              route="SIN RUTA"
              destination="No estás inscrito en ningún grupo"
              enter={!canAdminister}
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
