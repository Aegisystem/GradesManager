import { env } from "cloudflare:workers";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.detalle";
import { BackLink } from "~/components/back-link";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { Field, Notice, SecondaryButton } from "~/components/form";
import { closeSection, reopenSection } from "~/services/closing.server";
import { duplicateSection } from "~/services/duplicate.server";
import { Forbidden } from "~/services/forbidden";
import { listTerms } from "~/services/terms.server";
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
  return { name: user.name || user.email, ...roster, termCodes: (await listTerms(db)).map((t) => t.code) };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { user, actor } = await requireSignedIn(request);
  const form = await request.formData();
  const ctx = { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId };
  try {
    const intent = form.get("intent");
    if (intent === "close") return { intent, ...(await closeSection(ctx, user.id)) };
    if (intent === "reopen") return { intent, ...(await reopenSection(ctx, form.get("reason"), user.id)) };
    const result = await duplicateSection(getDb(env.DB), actor, { email: user.email, emailVerified: true }, params.sectionId, {
      termCode: form.get("termCode"),
      sectionNumber: form.get("sectionNumber"),
    });
    if (result.ok) throw redirect(`/grupos/${result.id}/plan`);
    return { intent: "duplicate", ...result };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export default function Grupo({ loaderData, actionData }: Route.ComponentProps) {
  const { section, students, termCodes } = loaderData;
  const duplicating = useNavigation().formData !== undefined;
  const failed = actionData && !actionData.ok && actionData.intent === "duplicate" ? actionData : undefined;
  const sectionFailed = actionData && !actionData.ok && actionData.intent !== "duplicate" ? actionData : undefined;
  const closed = section.closedAt !== null;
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
          {/* Two groups so nine destinations stay scannable: what concerns grades, and what concerns the class itself. */}
          <nav aria-label={`Páginas de ${section.subjectCode} Gr ${section.sectionNumber}`} className="space-y-1 border-t border-rule pt-3">
            {[
              {
                label: "Notas",
                links: [
                  ["plan", "Plan de evaluación"],
                  ["sabana", "Sábana"],
                  ["historial", "Historial"],
                  ["puntos", "Puntos ganados"],
                  ["exportar", "Exportar"],
                ],
              },
              {
                label: "Clase",
                links: [
                  ["asistencia", "Asistencia"],
                  ["equipos", "Equipos"],
                  ["monitores", "Monitores"],
                ],
              },
            ].map((group) => (
              <div key={group.label} className="grid grid-cols-[3.5rem_1fr] items-baseline">
                <span className="text-sm font-semibold text-ink-muted">{group.label}</span>
                <span className="flex flex-wrap gap-x-5">
                  {group.links.map(([path, text]) => (
                    <Link key={path} to={`/grupos/${section.id}/${path}`} className="inline-flex min-h-11 items-center font-semibold underline">
                      {text}
                    </Link>
                  ))}
                </span>
              </div>
            ))}
          </nav>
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
        <section className="mt-10 space-y-3 border-t border-rule-strong pt-6" aria-labelledby="cierre">
          <h2 id="cierre" className="text-xl font-bold">
            {closed ? "Grupo cerrado" : "Cerrar el grupo"}
          </h2>
          {closed ? (
            <>
              <p className="text-sm text-ink-muted">
                El grupo es de solo lectura: nadie puede cambiar notas, plan ni lista. Tus estudiantes lo siguen viendo.
                Reabrirlo pide un motivo y queda en el historial.
              </p>
              <Form method="post" noValidate className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
                <input type="hidden" name="intent" value="reopen" />
                <Field
                  id="reopen-reason"
                  label="Motivo para reabrir"
                  name="reason"
                  maxLength={500}
                  error={sectionFailed?.field === "reason" ? sectionFailed.error : undefined}
                />
                <SecondaryButton type="submit" className="h-12 sm:mt-7">
                  Reabrir el grupo
                </SecondaryButton>
              </Form>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                Ciérralo cuando hayas reportado las definitivas: queda de solo lectura y tus estudiantes lo siguen viendo.
                Puedes reabrirlo después con un motivo.
              </p>
              <details>
                <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline">Cerrar el grupo…</summary>
                <Form method="post" className="mt-2 space-y-3 border border-rule-strong bg-panel p-4">
                  <input type="hidden" name="intent" value="close" />
                  <p className="font-semibold">¿Cerrar {section.subjectCode} Gr {section.sectionNumber}? Nadie podrá cambiar notas hasta que lo reabras.</p>
                  <SecondaryButton type="submit" className="h-12">
                    Sí, cerrar el grupo
                  </SecondaryButton>
                </Form>
              </details>
            </>
          )}
          <Notice tone="error">{sectionFailed && sectionFailed.field !== "reason" ? sectionFailed.error : undefined}</Notice>
        </section>

        <section className="mt-10 space-y-3 border-t border-rule-strong pt-6" aria-labelledby="duplicar">
          <h2 id="duplicar" className="text-xl font-bold">
            Duplicar este grupo
          </h2>
          <p className="text-sm text-ink-muted">
            Crea un grupo nuevo con una copia del plan de evaluación, las actividades, las rúbricas y los enunciados. No se
            copian estudiantes, notas ni historial, y los dos grupos quedan independientes.
          </p>
          <Form method="post" noValidate className="grid gap-3 sm:grid-cols-[10rem_10rem_auto] sm:items-start">
            <div className="space-y-1.5">
              <label htmlFor="dup-term" className="block text-sm font-semibold">
                Periodo
              </label>
              <select
                id="dup-term"
                name="termCode"
                defaultValue={section.termCode}
                className="h-12 w-full border border-rule-strong bg-panel px-3 text-ink"
              >
                {termCodes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="dup-number"
              label="Número de grupo"
              name="sectionNumber"
              placeholder="02"
              error={failed?.field === "sectionNumber" ? failed.error : undefined}
            />
            <SecondaryButton type="submit" disabled={duplicating} className="h-12 sm:mt-7">
              {duplicating ? "Duplicando…" : `Duplicar ${section.subjectCode}`}
            </SecondaryButton>
          </Form>
          <Notice tone="error">{failed && failed.field !== "sectionNumber" ? failed.error : undefined}</Notice>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
