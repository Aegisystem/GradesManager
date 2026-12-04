import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { data, Form, useFetcher, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.equipos";
import { BackLink } from "~/components/back-link";
import { Field, Notice, PrimaryButton } from "~/components/form";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { Forbidden } from "~/services/forbidden";
import { getSectionHeader } from "~/services/sections.server";
import { createTeam, deleteTeam, listTeams, setTeam } from "~/services/teams.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Equipos · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Equipos" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  return { user, ctx: { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    const [teams, section] = await Promise.all([listTeams(ctx), getSectionHeader(ctx.db, params.sectionId)]);
    if (!section) throw NOT_FOUND();
    return { name: user.name || user.email, section, ...teams };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export async function action({ request, params }: Route.ActionArgs) {
  const { ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  const intent = form.get("intent");
  try {
    const result =
      intent === "create"
        ? await createTeam(ctx, form.get("name"))
        : intent === "move"
          ? await setTeam(ctx, String(form.get("enrollmentId") ?? ""), String(form.get("teamId") ?? "") || null)
          : intent === "delete"
            ? await deleteTeam(ctx, String(form.get("teamId") ?? ""))
            : { ok: false as const, error: "Acción desconocida." };
    return { intent: String(intent), ...result };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

function TeamPicker({ enrollmentId, teamId, teams, name }: { enrollmentId: string; teamId: string | null; teams: { id: string; name: string }[]; name: string }) {
  const fetcher = useFetcher<typeof action>();
  const failed = fetcher.state === "idle" && fetcher.data && !fetcher.data.ok ? fetcher.data.error : undefined;
  return (
    <fetcher.Form method="post" className="text-right">
      <input type="hidden" name="intent" value="move" />
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <select
        name="teamId"
        aria-label={`Equipo de ${name}`}
        defaultValue={teamId ?? ""}
        onChange={(e) => fetcher.submit(e.currentTarget.form)}
        className="h-11 border border-rule-strong bg-panel px-2 text-sm text-ink"
      >
        <option value="">Sin equipo</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {failed && <span className="block text-xs font-semibold text-alert">{failed}</span>}
    </fetcher.Form>
  );
}

export default function Equipos({ loaderData, actionData }: Route.ComponentProps) {
  const { section, teams, students } = loaderData;
  const ref = useRef<HTMLFormElement>(null);
  const busy = useNavigation().state !== "idle";
  const failed = actionData && !actionData.ok ? actionData : undefined;
  useEffect(() => {
    if (actionData?.ok && actionData.intent === "create") ref.current?.reset();
  }, [actionData]);

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}`}>
          {section.subjectCode} · Gr {section.sectionNumber}
        </BackLink>
        <Placard tone="red" route={section.subjectCode} suffix={`GR ${section.sectionNumber}`} destination="Equipos" headingLevel={1} enter>
          <p>En las actividades por equipo calificas a cada equipo una vez y la nota se copia a sus integrantes.</p>
          <p className="text-sm text-ink-muted">Cambiar a alguien de equipo no cambia las notas que ya tiene.</p>
        </Placard>

        <section className="mt-8 space-y-3" aria-labelledby="nuevo-equipo">
          <h2 id="nuevo-equipo" className="text-xl font-bold">
            Nuevo equipo
          </h2>
          <Form ref={ref} method="post" noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <input type="hidden" name="intent" value="create" />
            <Field id="team-name" label="Nombre" name="name" placeholder="Equipo 1" className="flex-1" error={failed?.intent === "create" ? failed.error : undefined} />
            <PrimaryButton type="submit" disabled={busy} className="sm:mt-7">
              Crear equipo
            </PrimaryButton>
          </Form>
        </section>

        {teams.length > 0 && (
          <section className="mt-10 space-y-3" aria-labelledby="equipos">
            <h2 id="equipos" className="text-xl font-bold">
              Equipos
            </h2>
            <ul className="border-t border-rule-strong">
              {teams.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-rule py-2">
                  <span>
                    <span className="font-bold">{t.name}</span>
                    <span className="text-sm text-ink-muted"> · {t.members.length === 0 ? "sin integrantes" : t.members.map((m) => m.name).join(", ")}</span>
                  </span>
                  {t.members.length === 0 && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="delete" />
                      <input type="hidden" name="teamId" value={t.id} />
                      <button type="submit" className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
                        Borrar
                      </button>
                    </Form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-10 space-y-3" aria-labelledby="integrantes">
          <h2 id="integrantes" className="text-xl font-bold">
            Integrantes
          </h2>
          {teams.length === 0 ? (
            <p className="text-ink-muted">Crea un equipo para empezar a asignar estudiantes.</p>
          ) : (
            <ul className="border-t border-rule-strong">
              {students.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-rule py-1">
                  <span>
                    <span className="font-semibold">{s.name}</span> <span className="text-xs text-ink-muted">{s.code}</span>
                  </span>
                  <TeamPicker enrollmentId={s.id} teamId={s.teamId} teams={teams} name={s.name} />
                </li>
              ))}
            </ul>
          )}
          <Notice tone="error">{failed && failed.intent !== "create" ? failed.error : undefined}</Notice>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
