import { env } from "cloudflare:workers";
import { and, asc, eq, isNull } from "drizzle-orm";
import { useEffect, useRef } from "react";
import { data, Form, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.puntos";
import { BackLink } from "~/components/back-link";
import { Field, Notice, PrimaryButton } from "~/components/form";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { enrollment } from "~/db/schema";
import { formatDay } from "~/lib/dates";
import { formatGrade } from "~/lib/grades/grade-input";
import { addBonus, listBonus, removeBonus } from "~/services/bonus.server";
import { Forbidden } from "~/services/forbidden";
import { getSectionRoster } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Puntos ganados · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Puntos ganados" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  return { user, ctx: { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    // getSectionRoster checks that this person teaches the section (or is an admin).
    const roster = await getSectionRoster(ctx.db, ctx.actor, ctx.person, params.sectionId);
    if (!roster) throw NOT_FOUND();
    const [students, bonus] = await Promise.all([
      ctx.db
        .select({ id: enrollment.id, name: enrollment.name, code: enrollment.studentCode })
        .from(enrollment)
        .where(and(eq(enrollment.sectionId, params.sectionId), isNull(enrollment.withdrawnAt)))
        .orderBy(asc(enrollment.position)),
      listBonus(ctx.db, params.sectionId),
    ]);
    return {
      name: user.name || user.email,
      section: roster.section,
      students: students.map((s) => ({
        ...s,
        entries: bonus.filter((b) => b.enrollmentId === s.id).map(({ createdAt, ...b }) => ({ ...b, day: formatDay(createdAt) })),
      })),
    };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export async function action({ request, params }: Route.ActionArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  try {
    if (form.get("intent") === "remove") return await removeBonus(ctx, String(form.get("id") ?? ""), user.id);
    return await addBonus(ctx, String(form.get("enrollmentId") ?? ""), { amount: form.get("amount"), reason: form.get("reason") }, user.id);
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

const points = (hundredths: number) => formatGrade((hundredths / 100).toFixed(2));

export default function PuntosGanados({ loaderData, actionData }: Route.ComponentProps) {
  const { section, students } = loaderData;
  const ref = useRef<HTMLFormElement>(null);
  const busy = useNavigation().state !== "idle";
  const failed = actionData && !actionData.ok ? actionData : undefined;
  useEffect(() => {
    if (actionData?.ok) ref.current?.reset();
  }, [actionData]);
  const withPoints = students.filter((s) => s.entries.length > 0);

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}`}>
          {section.subjectCode} · Gr {section.sectionNumber}
        </BackLink>
        <Placard
          tone="red"
          route={section.subjectCode}
          suffix={`GR ${section.sectionNumber}`}
          destination="Puntos ganados"
          headingLevel={1}
          enter
        >
          <p>Décimas que sumas directo a la definitiva de un estudiante, cada una con su motivo. La definitiva nunca pasa de 5,00.</p>
          <p className="text-sm text-ink-muted">
            El estudiante ve cada entrada con su motivo. Después de publicar, agregar o retirar puntos queda en el historial.
          </p>
        </Placard>

        <section className="mt-8 space-y-3" aria-labelledby="agregar">
          <h2 id="agregar" className="text-xl font-bold">
            Agregar puntos
          </h2>
          <Form ref={ref} method="post" noValidate className="grid gap-3 sm:grid-cols-[1fr_7rem] sm:items-start">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="bonus-student" className="block text-sm font-semibold">
                Estudiante
              </label>
              <select id="bonus-student" name="enrollmentId" className="h-12 w-full border border-rule-strong bg-panel px-3 text-ink">
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.code}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="bonus-reason"
              label="Motivo"
              name="reason"
              maxLength={500}
              error={failed?.field === "reason" ? failed.error : undefined}
            />
            <Field
              id="bonus-amount"
              label="Puntos"
              name="amount"
              inputMode="decimal"
              placeholder="0,3"
              error={failed?.field === "amount" ? failed.error : undefined}
            />
            <PrimaryButton type="submit" disabled={busy} className="sm:col-span-2 sm:justify-self-start">
              {busy ? "Guardando…" : "Agregar puntos"}
            </PrimaryButton>
          </Form>
          <Notice tone="error">{failed && failed.field !== "reason" && failed.field !== "amount" ? failed.error : undefined}</Notice>
        </section>

        <section className="mt-10 space-y-3" aria-labelledby="otorgados">
          <h2 id="otorgados" className="text-xl font-bold">
            Puntos otorgados
          </h2>
          {withPoints.length === 0 ? (
            <p className="text-ink-muted">Aún nadie tiene puntos ganados en este grupo.</p>
          ) : (
            <ul className="border-t border-rule-strong">
              {withPoints.map((s) => (
                <li key={s.id} className="border-b border-rule py-3">
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-bold">{s.name}</span>
                    <span className="font-extrabold">+{points(s.entries.reduce((n, e) => n + e.amount, 0))}</span>
                  </p>
                  <ul className="mt-1 space-y-1 text-sm">
                    {s.entries.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          +{points(e.amount)} · {e.reason} <span className="text-ink-muted">· {e.day}</span>
                        </span>
                        <Form method="post">
                          <input type="hidden" name="intent" value="remove" />
                          <input type="hidden" name="id" value={e.id} />
                          <button type="submit" className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline">
                            Retirar
                          </button>
                        </Form>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
