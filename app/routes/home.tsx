import { Link } from "react-router";

import type { Route } from "./+types/home";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";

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

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 pt-12 sm:px-6 sm:pt-20">
        <h1 className="font-sign text-[clamp(2.25rem,9vw,4rem)] leading-none">GradesManager</h1>
        <p className="mt-6 max-w-[60ch] text-lg">
          Sábana de notas en línea para los grupos de la Universidad de Ibagué. Los docentes
          registran y publican las notas, y cada estudiante consulta las suyas entrando con su
          cuenta de Google.
        </p>
        <p className="mt-3 max-w-[60ch] text-ink-muted">
          Cada cambio a una nota publicada queda registrado con su motivo y su autor, y el
          estudiante lo ve. La app se empieza a usar en el periodo 2027A.
        </p>
        <Link
          to="/entrar"
          className="mt-8 inline-flex h-12 items-center border border-rule-strong bg-ink px-6 font-semibold text-ground no-underline hover:bg-enamel-red hover:text-on-enamel"
        >
          Entrar con Google
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
