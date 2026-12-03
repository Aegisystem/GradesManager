import { Link, redirect } from "react-router";

import type { Route } from "./+types/home";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getSignedIn } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "GradesManager · Sábana de notas en línea" },
    {
      name: "description",
      content:
        "Los docentes registran y publican las notas de sus grupos, y cada estudiante consulta las suyas con su cuenta de Google.",
    },
  ];
}

// Without a session cookie this never touches the database.
export async function loader({ request }: Route.LoaderArgs) {
  if (await getSignedIn(request)) throw redirect("/inicio");
  return null;
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 pt-10 sm:px-6 sm:pt-16">
        <Placard tone="red" route="NOTAS" destination="Sábana de notas en línea" headingLevel={1} enter>
          <p className="max-w-[60ch] text-lg">
            Los docentes de la Universidad de Ibagué registran y publican las notas de sus grupos, y
            cada estudiante consulta las suyas entrando con su cuenta de Google.
          </p>
          <p className="max-w-[60ch] text-ink-muted">
            Cada cambio a una nota publicada queda registrado con su motivo y su autor, y el
            estudiante lo ve. La app se empieza a usar en el periodo 2027A.
          </p>
          <Link
            to="/entrar"
            className="inline-flex h-12 items-center border border-rule-strong bg-ink px-6 font-semibold text-ground no-underline hover:bg-enamel-red hover:text-on-enamel"
          >
            Entrar
          </Link>
        </Placard>
      </main>
      <SiteFooter />
    </>
  );
}
