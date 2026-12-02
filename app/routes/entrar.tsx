import { Link, redirect } from "react-router";

import type { Route } from "./+types/entrar";
import { GoogleSignInButton } from "~/components/google-sign-in-button";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getSignedIn } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Entrar · GradesManager" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  if (await getSignedIn(request)) throw redirect("/inicio");
  const failed = new URL(request.url).searchParams.has("error");
  return { failed };
}

export default function Entrar({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-4 pt-10 sm:pt-16">
        <Placard tone="red" route="ENTRAR" destination="Tus notas de cada grupo" headingLevel={1} enter>
          <p>
            Entra con la cuenta de Google que tu docente registró en la lista de clase. Casi siempre
            es tu correo institucional.
          </p>
          {loaderData.failed && (
            <p role="alert" className="font-semibold text-enamel-red dark:text-[#ff8a80]">
              Google no completó el inicio de sesión. Intenta de nuevo; si se repite, prueba con otra
              cuenta.
            </p>
          )}
          <GoogleSignInButton />
          <p className="text-sm text-ink-muted">
            Al entrar aceptas los{" "}
            <Link to="/terminos" className="text-ink underline">
              términos de uso
            </Link>{" "}
            y autorizas el tratamiento de tus datos según la{" "}
            <Link to="/privacidad" className="text-ink underline">
              política de privacidad
            </Link>
            .
          </p>
        </Placard>
      </main>
      <SiteFooter />
    </>
  );
}
