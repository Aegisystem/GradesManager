import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { data, Form, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.monitores";
import { BackLink } from "~/components/back-link";
import { Field, Notice, PrimaryButton, SecondaryButton } from "~/components/form";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { assignActivities, inviteAssistant, listAssistants, removeAssistant } from "~/services/assistants.server";
import { Forbidden } from "~/services/forbidden";
import * as plan from "~/services/plan.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Monitores · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Monitores" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  return { user, ctx: { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    const [assistants, current] = await Promise.all([listAssistants(ctx), plan.getPlan(ctx)]);
    const activities = current.periods.flatMap((p) => p.categories.flatMap((c) => c.activities.map((a) => ({ id: a.id, name: a.name, published: a.published }))));
    return { name: user.name || user.email, section: current.section, assistants, activities };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export async function action({ request, params }: Route.ActionArgs) {
  const { ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  const intent = form.get("intent");
  const id = String(form.get("id") ?? "");
  try {
    const result =
      intent === "invite"
        ? await inviteAssistant(ctx, form.get("email"))
        : intent === "remove"
          ? await removeAssistant(ctx, id)
          : intent === "assign"
            ? await assignActivities(ctx, id, form.getAll("activityId").map(String))
            : { ok: false as const, error: "Acción desconocida." };
    return { intent: String(intent), id, ...result };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export default function Monitores({ loaderData, actionData }: Route.ComponentProps) {
  const { section, assistants, activities } = loaderData;
  const inviteRef = useRef<HTMLFormElement>(null);
  const busy = useNavigation().state !== "idle";
  const failed = actionData && !actionData.ok ? actionData : undefined;
  useEffect(() => {
    if (actionData?.ok && actionData.intent === "invite") inviteRef.current?.reset();
  }, [actionData]);

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}`}>
          {section.subjectCode} · Gr {section.sectionNumber}
        </BackLink>
        <Placard tone="red" route={section.subjectCode} suffix={`GR ${section.sectionNumber}`} destination="Monitores" headingLevel={1} enter>
          <p>Un monitor califica las actividades que le asignes, mientras no estén publicadas, y puede tomar asistencia.</p>
          <p className="text-sm text-ink-muted">
            No puede publicar, modificar notas publicadas, cambiar pesos ni ver acumulados, definitivas o historial. Entra con
            su cuenta de Google usando el correo que escribas aquí.
          </p>
        </Placard>

        <section className="mt-8 space-y-3" aria-labelledby="invitar">
          <h2 id="invitar" className="text-xl font-bold">
            Invitar monitor
          </h2>
          <Form ref={inviteRef} method="post" noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <input type="hidden" name="intent" value="invite" />
            <Field
              id="assistant-email"
              label="Correo"
              name="email"
              type="email"
              inputMode="email"
              className="flex-1"
              error={failed?.intent === "invite" ? failed.error : undefined}
            />
            <PrimaryButton type="submit" disabled={busy} className="sm:mt-7">
              Invitar
            </PrimaryButton>
          </Form>
        </section>

        <section className="mt-10 space-y-4" aria-labelledby="actuales">
          <h2 id="actuales" className="text-xl font-bold">
            Monitores del grupo
          </h2>
          {assistants.length === 0 && <p className="text-ink-muted">Este grupo aún no tiene monitores.</p>}
          {assistants.map((a) => (
            <article key={a.id} className="space-y-3 border border-rule-strong bg-panel p-4" aria-label={`Monitor ${a.email}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold break-all">{a.email}</p>
                <Form method="post">
                  <input type="hidden" name="intent" value="remove" />
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
                    Quitar
                  </button>
                </Form>
              </div>
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="assign" />
                <input type="hidden" name="id" value={a.id} />
                <fieldset>
                  <legend className="text-sm font-semibold">Actividades que puede calificar</legend>
                  {activities.length === 0 ? (
                    <p className="text-sm text-ink-muted">Aún no hay actividades en el plan.</p>
                  ) : (
                    <ul className="mt-1">
                      {activities.map((act) => (
                        <li key={act.id}>
                          <label className={`flex min-h-11 items-start gap-3 py-2 ${act.published ? "text-ink-muted" : ""}`}>
                            <input
                              type="checkbox"
                              name="activityId"
                              value={act.id}
                              defaultChecked={a.activityIds.includes(act.id)}
                              // A published activity only changes through amendments, which a monitor cannot make.
                              disabled={act.published}
                              className="mt-0.5 size-5 shrink-0 accent-[var(--ink)]"
                            />
                            <span>
                              {act.name}
                              {act.published && <span className="text-sm"> · publicada</span>}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </fieldset>
                <SecondaryButton type="submit" disabled={busy}>
                  Guardar actividades
                </SecondaryButton>
              </Form>
              {failed && failed.id === a.id && <Notice tone="error">{failed.error}</Notice>}
            </article>
          ))}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
