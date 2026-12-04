import { env } from "cloudflare:workers";
import { useState } from "react";
import { data, Form, useFetcher, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.asistencia.sesion";
import { BackLink } from "~/components/back-link";
import { Notice, PrimaryButton } from "~/components/form";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { formatCalendarDate } from "~/lib/dates";
import { getSessionSheet, saveAttendance, setExcused } from "~/services/attendance.server";
import { Forbidden } from "~/services/forbidden";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Asistencia ${loaderData.day} · ${s.subjectCode} Gr ${s.sectionNumber}` : "Asistencia" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  return { user, ctx: { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    const [sheet, section] = await Promise.all([getSessionSheet(ctx, params.sessionId), getSectionHeader(ctx.db, params.sectionId)]);
    if (!section || sheet.session.cancelled) throw NOT_FOUND();
    return { name: user.name || user.email, section, ...sheet, day: formatCalendarDate(sheet.session.date) };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export async function action({ request, params }: Route.ActionArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  try {
    if (form.get("intent") === "excuse") {
      return { intent: "excuse", ...(await setExcused(ctx, params.sessionId, String(form.get("enrollmentId") ?? ""), form.get("excused") === "true")) };
    }
    return { intent: "save", ...(await saveAttendance(ctx, params.sessionId, form.getAll("absent").map(String), user.id)) };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

/** The excuse toggle submits on its own (not through the attendance form, which it sits next to, not inside). */
function Excuse({ enrollmentId, excused, name }: { enrollmentId: string; excused: boolean; name: string }) {
  const fetcher = useFetcher<typeof action>();
  const pending = fetcher.formData ? fetcher.formData.get("excused") === "true" : excused;
  const failed = fetcher.state === "idle" && fetcher.data && !fetcher.data.ok ? fetcher.data.error : undefined;
  return (
    <span className="text-right">
      <button
        type="button"
        onClick={() => fetcher.submit({ intent: "excuse", enrollmentId, excused: String(!pending) }, { method: "post" })}
        className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline"
        aria-label={`${pending ? "Quitar la excusa de" : "Justificar la inasistencia de"} ${name}`}
      >
        {pending ? "Justificada · quitar" : "Justificar"}
      </button>
      {failed && <span className="block text-xs font-semibold text-alert">{failed}</span>}
    </span>
  );
}

export default function TomarAsistencia({ loaderData, actionData }: Route.ComponentProps) {
  const { section, session, students, mayExcuse, closed, day } = loaderData;
  const [absent, setAbsent] = useState(() => new Set(students.filter((s) => s.absent).map((s) => s.id)));
  const busy = useNavigation().state !== "idle";
  const saved = actionData?.intent === "save" && actionData.ok;

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}/asistencia`}>Sesiones</BackLink>
        <Placard tone="red" route={section.subjectCode} suffix={`GR ${section.sectionNumber}`} destination={`Asistencia · ${day}`} headingLevel={1} enter>
          <p>Todos empiezan presentes: marca solo a quienes faltaron y guarda.</p>
          <p className="font-semibold" aria-live="polite">
            {absent.size === 0 ? "Nadie faltó." : `${absent.size} ${absent.size === 1 ? "inasistencia" : "inasistencias"}.`}
            {session.taken ? " Esta sesión ya tenía asistencia; guardar la reemplaza." : ""}
          </p>
        </Placard>

        {closed && (
          <div className="mt-6">
            <Notice tone="error">Este grupo está cerrado: la asistencia es de solo lectura.</Notice>
          </div>
        )}

        <Form method="post" className="mt-6 space-y-4">
          <ul className="border-t border-rule-strong">
            {students.map((s) => {
              const isAbsent = absent.has(s.id);
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 border-b border-rule">
                  <label className="flex min-h-14 flex-1 cursor-pointer items-center gap-3 py-2">
                    <input
                      type="checkbox"
                      name="absent"
                      value={s.id}
                      checked={isAbsent}
                      disabled={closed}
                      onChange={(e) => {
                        const next = new Set(absent);
                        if (e.currentTarget.checked) next.add(s.id);
                        else next.delete(s.id);
                        setAbsent(next);
                      }}
                      className="size-6 accent-[var(--enamel-red)]"
                    />
                    <span className="min-w-0">
                      <span className={`block font-semibold ${isAbsent ? "text-alert" : ""}`}>{s.name}</span>
                      <span className="block text-xs text-ink-muted">
                        {s.code} · {isAbsent ? "faltó" : "presente"}
                      </span>
                    </span>
                  </label>
                  {mayExcuse && s.absent && !closed && <Excuse enrollmentId={s.id} excused={s.excused} name={s.name} />}
                </li>
              );
            })}
          </ul>
          {!closed && (
            <PrimaryButton type="submit" disabled={busy}>
              {busy ? "Guardando…" : "Guardar asistencia"}
            </PrimaryButton>
          )}
          <Notice>{saved ? "Asistencia guardada." : undefined}</Notice>
          <Notice tone="error">{actionData && !actionData.ok ? actionData.error : undefined}</Notice>
        </Form>
      </main>
      <SiteFooter />
    </>
  );
}
