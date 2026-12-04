import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";
import { data, Link, useFetcher } from "react-router";

import type { Route } from "./+types/grupos.lista";
import { BackLink } from "~/components/back-link";
import { Notice, PrimaryButton, SecondaryButton } from "~/components/form";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { parseMatr43 } from "~/lib/matr43/matr43";
import { readWorkbook } from "~/lib/matr43/xlsx";
import { parseRosterUpdate, type RosterEntry } from "~/lib/roster-import";
import { Forbidden } from "~/services/forbidden";
import { applyRoster, diffRoster, getSectionRoster, type RosterDiff } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Actualizar lista · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Actualizar lista" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request) {
  const { user, actor } = await requireSignedIn(request);
  return { user, actor, db: getDb(env.DB), person: { email: user.email, emailVerified: true } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor, db, person } = await context(request);
  try {
    const roster = await getSectionRoster(db, actor, person, params.sectionId);
    if (!roster) throw NOT_FOUND();
    return { name: user.name || user.email, section: roster.section, students: roster.students.length };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

type ActionData = { ok: boolean; applied?: boolean; diff?: RosterDiff; error?: string };

export async function action({ request, params }: Route.ActionArgs): Promise<ActionData> {
  const { actor, db, person } = await context(request);
  const form = await request.formData();
  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    return { ok: false, error: "No pudimos leer la lista enviada." };
  }
  const parsed = parseRosterUpdate(payload);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    if (form.get("intent") === "apply") {
      const result = await applyRoster(db, actor, person, params.sectionId, parsed.students, String(form.get("signature") ?? ""));
      return result.ok
        ? { ok: true, applied: true, diff: result.diff }
        : {
            ok: false,
            diff: result.diff,
            error:
              "closed" in result && result.closed
                ? "Este grupo está cerrado y no admite cambios. Para actualizar la lista, reábrelo con un motivo."
                : "La lista del grupo cambió mientras revisabas. Revisa los cambios de nuevo.",
          };
    }
    return { ok: true, diff: await diffRoster(db, actor, person, params.sectionId, parsed.students) };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

function Changes({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="font-bold">
        {title} ({items.length})
      </h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-6 text-sm marker:text-enamel-red">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

export default function ActualizarLista({ loaderData }: Route.ComponentProps) {
  const { section } = loaderData;
  const fetcher = useFetcher<typeof action>();
  const [students, setStudents] = useState<RosterEntry[] | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const diff = result?.diff;
  const busy = fetcher.state !== "idle";

  async function readFile(file: File | undefined) {
    setReadError(null);
    setStudents(null);
    if (!file) return;
    try {
      // Read here, in the browser: only code, name and email leave this computer.
      const block = parseMatr43(readWorkbook(new Uint8Array(await file.arrayBuffer()))).find(
        (b) => b.subjectCode === section.subjectCode && b.sectionNumber === section.sectionNumber && b.termCode === section.termCode,
      );
      if (!block) {
        setReadError(`Este archivo no trae el grupo ${section.subjectCode} Gr ${section.sectionNumber} del periodo ${section.termCode}.`);
        return;
      }
      const found = block.students.map(({ code, name, email }) => ({ code, name, email }));
      setStudents(found);
      fetcher.submit({ intent: "preview", payload: JSON.stringify({ students: found }) }, { method: "post" });
    } catch {
      setReadError("No pudimos leer el archivo. Descarga otra vez el reporte MATR43 en formato .xlsx.");
    }
  }

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  const nothingChanges =
    diff && diff.joining.length + diff.leaving.length + diff.restored.length + diff.changed.length === 0 && !diff.reordered;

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
          destination="Actualizar lista de clase"
          headingLevel={1}
          enter
        >
          <p>
            Sube la MATR43 más reciente. Antes de aplicar nada verás quién entra, quién sale y qué nombres o correos
            cambian.
          </p>
          <p className="text-sm text-ink-muted">
            Quien sale queda como retirado: conserva sus notas y puede seguir viéndolas, pero ya no aparece al calificar ni
            en la sábana. El archivo se lee en tu navegador; solo se envían código, nombre y correo.
          </p>
          <div className="space-y-1.5">
            <label htmlFor="matr43" className="block text-sm font-semibold">
              Archivo MATR43 (.xlsx)
            </label>
            <input
              id="matr43"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => readFile(e.currentTarget.files?.[0])}
              aria-describedby={readError ? "matr43-error" : undefined}
              className="block w-full border border-rule-strong bg-panel p-2 text-sm file:mr-3 file:h-10 file:cursor-pointer file:border file:border-rule-strong file:bg-ground file:px-3 file:font-semibold file:text-ink"
            />
            {busy && <p className="text-sm text-ink-muted">Comparando con la lista actual…</p>}
            {readError && (
              <p id="matr43-error" role="alert" className="text-sm font-semibold text-alert">
                {readError}
              </p>
            )}
          </div>
        </Placard>

        <div ref={resultRef} tabIndex={-1} className="mt-8 space-y-5 outline-none">
          {result?.error && <Notice tone="error">{result.error}</Notice>}
          {result?.applied ? (
            <Notice>
              Lista actualizada. <Link to={`/grupos/${section.id}`} className="underline">Ver la lista de clase</Link>
            </Notice>
          ) : (
            diff &&
            students && (
              <section aria-labelledby="cambios" className="space-y-5">
                <h2 id="cambios" className="text-xl font-bold">
                  {nothingChanges ? "La lista ya está al día" : "Cambios que se aplicarán"}
                </h2>
                <Changes title="Entran" items={diff.joining.map((s) => `${s.name} · ${s.code} · ${s.email}`)} />
                <Changes title="Vuelven (estaban retirados)" items={diff.restored.map((s) => `${s.name} · ${s.code}`)} />
                <Changes title="Salen y quedan retirados" items={diff.leaving.map((s) => `${s.name} · ${s.code}`)} />
                <Changes
                  title="Cambian de nombre o correo"
                  items={diff.changed.map(
                    (c) =>
                      `${c.code}: ${c.before.name === c.after.name ? c.after.name : `${c.before.name} → ${c.after.name}`}${
                        c.before.email === c.after.email ? "" : ` · ${c.before.email} → ${c.after.email}`
                      }`,
                  )}
                />
                <p className="text-sm text-ink-muted">
                  {diff.unchanged} {diff.unchanged === 1 ? "estudiante sigue igual" : "estudiantes siguen igual"}.
                  {diff.reordered ? " El orden de la lista cambia al de este archivo." : ""}
                </p>
                {!nothingChanges && (
                  <div className="flex flex-wrap gap-3">
                    <PrimaryButton
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        fetcher.submit(
                          { intent: "apply", signature: diff.signature, payload: JSON.stringify({ students }) },
                          { method: "post" },
                        )
                      }
                    >
                      {busy ? "Aplicando…" : "Aplicar cambios"}
                    </PrimaryButton>
                    <SecondaryButton type="button" className="h-12" onClick={() => setStudents(null)}>
                      Cancelar
                    </SecondaryButton>
                  </div>
                )}
              </section>
            )
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
