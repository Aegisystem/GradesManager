import type { Route } from "./+types/home";
import { SiteFooter } from "~/components/site-footer";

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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col px-6 py-12">
      <div className="flex flex-1 flex-col justify-center gap-6">
        <h1 className="text-4xl font-semibold">GradesManager</h1>
        <p className="text-lg text-gray-700 dark:text-gray-300">
          Sábana de notas en línea para grupos universitarios. Los docentes registran y publican las
          notas de sus grupos, y cada estudiante consulta las suyas entrando con su cuenta de Google.
        </p>
        <ul className="list-disc space-y-2 pl-6 text-gray-700 dark:text-gray-300">
          <li>Cada estudiante ve su nota por actividad, el desglose por criterio y las observaciones.</li>
          <li>El acumulado muestra la nota sobre lo publicado hasta hoy y lo que falta para aprobar.</li>
          <li>Cada cambio a una nota publicada queda registrado con su motivo y su autor.</li>
        </ul>
        <p className="text-sm text-gray-500">El inicio de sesión estará disponible pronto.</p>
      </div>
      <SiteFooter />
    </main>
  );
}
