import { env } from "cloudflare:workers";
import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.detalle";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { Field, Notice, PrimaryButton, SecondaryButton } from "~/components/form";
import { closeSection, reopenSection } from "~/services/closing.server";
import { duplicateSection } from "~/services/duplicate.server";
import { Forbidden } from "~/services/forbidden";
import { listTerms } from "~/services/terms.server";
import { getSectionRoster, sectionRoleOf } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";
import { displayName } from "~/lib/display-name";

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
  const [open, setOpen] = useState<"close" | "duplicate" | null>(failed ? "duplicate" : sectionFailed && !closed ? "close" : null);
  const toggle = (k: "close" | "duplicate") => setOpen((o) => (o === k ? null : k));
  return (
    <SectionShell name={loaderData.name} section={section} current="">
      <PageHeader
        title="Lista de clase"
        actions={
          <>
            {!closed && (
              <Link to={`/grupos/${section.id}/lista`} className="inline-flex h-9 cursor-pointer items-center rounded-md border border-rule-strong bg-panel px-3 text-sm font-semibold text-ink no-underline hover:bg-subtle aria-expanded:bg-subtle">
                Actualizar desde la MATR43
              </Link>
            )}
            <button type="button" aria-expanded={open === "duplicate"} onClick={() => toggle("duplicate")} className="inline-flex h-9 cursor-pointer items-center rounded-md border border-rule-strong bg-panel px-3 text-sm font-semibold text-ink no-underline hover:bg-subtle aria-expanded:bg-subtle">
              Duplicar grupo
            </button>
            {!closed && (
              <button type="button" aria-expanded={open === "close"} onClick={() => toggle("close")} className="inline-flex h-9 cursor-pointer items-center rounded-md border border-rule-strong bg-panel px-3 text-sm font-semibold text-ink no-underline hover:bg-subtle aria-expanded:bg-subtle">
                Cerrar grupo
              </button>
            )}
          </>
        }
      >
        <p>
          {students.length} {students.length === 1 ? "estudiante" : "estudiantes"} · periodo {section.termCode}
        </p>
      </PageHeader>

      {closed && (
        <section className="mt-4 space-y-3 rounded-md bg-subtle p-4" aria-labelledby="cierre">
          <h2 id="cierre" className="font-semibold">
            Grupo cerrado
          </h2>
          <p className="text-sm text-ink-muted">Es de solo lectura y tus estudiantes lo siguen viendo. Reabrirlo pide un motivo, que queda en el historial.</p>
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
        </section>
      )}

      {open === "close" && !closed && (
        <Form method="post" className="mt-4 space-y-3 rounded-md bg-subtle p-4">
          <input type="hidden" name="intent" value="close" />
          <p className="font-semibold">
            ¿Cerrar {section.subjectCode} GR {section.sectionNumber}? Hazlo cuando hayas reportado las definitivas: nadie podrá cambiar
            notas hasta que lo reabras.
          </p>
          <div className="flex gap-2">
            <PrimaryButton type="submit" className="h-11">
              Sí, cerrar el grupo
            </PrimaryButton>
            <SecondaryButton type="button" onClick={() => setOpen(null)}>
              Cancelar
            </SecondaryButton>
          </div>
        </Form>
      )}
      <div className="mt-2">
        <Notice tone="error">{sectionFailed && sectionFailed.field !== "reason" ? sectionFailed.error : undefined}</Notice>
      </div>

      {open === "duplicate" && (
        <section className="mt-2 space-y-3 rounded-md bg-subtle p-4" aria-labelledby="duplicar">
          <h2 id="duplicar" className="font-semibold">
            Duplicar este grupo
          </h2>
          <p className="text-sm text-ink-muted">Copia el plan, las actividades, las rúbricas y los enunciados. No copia estudiantes, notas ni historial.</p>
          <Form method="post" noValidate className="grid gap-3 sm:grid-cols-[10rem_10rem_auto] sm:items-start">
            <div className="space-y-1.5">
              <label htmlFor="dup-term" className="block text-sm font-semibold">
                Periodo
              </label>
              <select
                id="dup-term"
                name="termCode"
                defaultValue={section.termCode}
                className="h-12 w-full rounded-md border border-rule-strong bg-panel px-3 text-ink"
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
            <PrimaryButton type="submit" disabled={duplicating} className="h-12 sm:mt-7">
              {duplicating ? "Duplicando…" : `Duplicar ${section.subjectCode}`}
            </PrimaryButton>
          </Form>
          <Notice tone="error">{failed && failed.field !== "sectionNumber" ? failed.error : undefined}</Notice>
        </section>
      )}

      <div className="mt-4 overflow-x-auto rounded-md border border-rule" role="region" aria-label="Lista de clase" tabIndex={0}>
        <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
          <thead className="bg-subtle">
            <tr className="border-b border-rule">
              <th scope="col" className="w-12 px-3 py-2 font-semibold">#</th>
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
                <td className="px-3 py-2">{displayName(s.name)}</td>
                <td className="px-3 py-2 break-all">{s.email}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionShell>
  );
}
