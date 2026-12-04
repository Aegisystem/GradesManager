import { env } from "cloudflare:workers";
import { data, Form, Link, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.asistencia";
import { BackLink } from "~/components/back-link";
import { Field, Notice, PrimaryButton } from "~/components/form";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { formatCalendarDate } from "~/lib/dates";
import { can } from "~/lib/permissions";
import { addExtraSession, getSessions, setSchedule, setSessionCancelled, todayInColombia } from "~/services/attendance.server";
import { Forbidden } from "~/services/forbidden";
import { getSectionHeader, sectionRoleOf } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Asistencia · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Asistencia" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });
const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
// Short enough that a session and its actions fit one line on a phone: "mar 16 feb".
const SHORT_DAY = new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  return { user, ctx: { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    const [sessions, section, role] = await Promise.all([
      getSessions(ctx),
      getSectionHeader(ctx.db, params.sectionId),
      sectionRoleOf(ctx.db, ctx.person, params.sectionId),
    ]);
    if (!section) throw NOT_FOUND();
    return {
      name: user.name || user.email,
      section,
      ...sessions,
      today: todayInColombia(),
      mayManage: can(ctx.actor, "manageSection", { role }),
      sessions: sessions.sessions.map((s) => ({
        ...s,
        label: SHORT_DAY.format(new Date(`${s.date}T00:00:00Z`)).replace(/[.,]/g, "").replace(" de ", " "),
      })),
    };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export async function action({ request, params }: Route.ActionArgs) {
  const { ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  const intent = String(form.get("intent"));
  try {
    const result =
      intent === "schedule"
        ? await setSchedule(ctx, form.getAll("weekday"))
        : intent === "cancel" || intent === "restore"
          ? await setSessionCancelled(ctx, String(form.get("id") ?? ""), intent === "cancel")
          : intent === "extra"
            ? await addExtraSession(ctx, form.get("date"))
            : { ok: false as const, error: "Acción desconocida." };
    return { intent, ...result };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export default function Asistencia({ loaderData, actionData }: Route.ComponentProps) {
  const { section, schedule, sessions, planned, today, mayManage, startsOn, endsOn } = loaderData;
  // The next class to take: today's, or the first one after it.
  const next = sessions.find((s) => !s.cancelled && s.date >= today)?.id;
  const busy = useNavigation().state !== "idle";
  const failed = actionData && !actionData.ok ? actionData : undefined;

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={mayManage ? `/grupos/${section.id}` : "/inicio"}>
          {mayManage ? `${section.subjectCode} · Gr ${section.sectionNumber}` : "Tus grupos"}
        </BackLink>
        <Placard tone="red" route={section.subjectCode} suffix={`GR ${section.sectionNumber}`} destination="Asistencia" headingLevel={1} enter>
          <p>
            {planned} {planned === 1 ? "sesión planeada" : "sesiones planeadas"} entre el {formatCalendarDate(startsOn)} y el{" "}
            {formatCalendarDate(endsOn)}. Quien falte a más del 20 % sin excusa pierde por inasistencia.
          </p>
          <p className="text-sm text-ink-muted">Los festivos de Colombia se saltan solos. Las sesiones canceladas no cuentan.</p>
        </Placard>

        {mayManage && (
          <section className="mt-8 space-y-3" aria-labelledby="horario">
            <h2 id="horario" className="text-xl font-bold">
              Horario
            </h2>
            <Form method="post" className="space-y-3">
              <input type="hidden" name="intent" value="schedule" />
              <fieldset>
                <legend className="text-sm font-semibold">Días de clase (de 1 a 3)</legend>
                <div className="mt-1 flex flex-wrap gap-x-5">
                  {WEEKDAYS.map((label, i) => (
                    <label key={label} className="flex min-h-11 items-center gap-2">
                      <input type="checkbox" name="weekday" value={i + 1} defaultChecked={schedule.includes(i + 1)} className="size-5 accent-[var(--ink)]" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="text-sm text-ink-muted">
                Cambiar el horario rehace las sesiones desde hoy. Las pasadas y las que ya tienen asistencia no cambian.
              </p>
              <PrimaryButton type="submit" disabled={busy}>
                Guardar horario
              </PrimaryButton>
              <Notice tone="error">{failed?.intent === "schedule" ? failed.error : undefined}</Notice>
            </Form>
          </section>
        )}

        <section className="mt-10 space-y-3" aria-labelledby="sesiones">
          <h2 id="sesiones" className="text-xl font-bold">
            Sesiones
          </h2>
          {sessions.length === 0 ? (
            <p className="text-ink-muted">{mayManage ? "Elige el horario para generar las sesiones." : "Tu docente aún no ha puesto el horario."}</p>
          ) : (
            <ul className="border-t border-rule-strong">
              {sessions.map((s) => (
                <li
                  key={s.id}
                  className={`flex items-center justify-between gap-3 border-b border-rule py-1 ${s.cancelled ? "text-ink-muted" : ""} ${s.id === next ? "font-bold" : ""}`}
                >
                  <span className="min-w-0">
                    <span className={`font-semibold first-letter:uppercase ${s.cancelled ? "line-through" : ""}`}>{s.label}</span>
                    <span className="text-sm text-ink-muted">
                      {s.kind === "extra" ? " · extra" : ""}
                      {s.cancelled ? " · cancelada" : s.taken ? " · tomada" : s.date === today ? " · hoy" : s.id === next ? " · próxima" : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-4 text-sm">
                    {!s.cancelled && (
                      <Link to={`/grupos/${section.id}/asistencia/${s.id}`} className="inline-flex min-h-11 items-center font-semibold underline">
                        {s.taken ? "Ver" : "Tomar asistencia"}
                      </Link>
                    )}
                    {mayManage && !s.taken && (
                      <Form method="post">
                        <input type="hidden" name="intent" value={s.cancelled ? "restore" : "cancel"} />
                        <input type="hidden" name="id" value={s.id} />
                        <button type="submit" className="inline-flex min-h-11 cursor-pointer items-center underline">
                          {s.cancelled ? "Restaurar" : "Cancelar"}
                        </button>
                      </Form>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Notice tone="error">{failed && (failed.intent === "cancel" || failed.intent === "restore") ? failed.error : undefined}</Notice>
          {mayManage && (
            <Form method="post" noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <input type="hidden" name="intent" value="extra" />
              <Field
                id="extra-date"
                label="Agregar una sesión extra"
                name="date"
                type="date"
                min={startsOn}
                max={endsOn}
                className="sm:w-60"
                error={failed?.intent === "extra" ? failed.error : undefined}
              />
              <PrimaryButton type="submit" disabled={busy} className="sm:mt-7">
                Agregar sesión
              </PrimaryButton>
            </Form>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
