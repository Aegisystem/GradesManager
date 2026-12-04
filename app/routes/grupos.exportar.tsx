import { env } from "cloudflare:workers";
import { useState } from "react";
import { data } from "react-router";

import type { Route } from "./+types/grupos.exportar";
import { PrimaryButton, SecondaryButton } from "~/components/form";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { finalSheet, gradebookSheets, pendingIn, periodSheet } from "~/lib/export/exports";
import { writeWorkbook, type OutSheet } from "~/lib/export/xlsx-write";
import { Forbidden } from "~/services/forbidden";
import { getGradebook } from "~/services/section-grades.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Exportar · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Exportar" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  try {
    const [book, section] = await Promise.all([
      getGradebook({ db, actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId }, { detail: true }),
      getSectionHeader(db, params.sectionId),
    ]);
    if (!section) throw NOT_FOUND();
    return { name: user.name || user.email, section, book };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

/** Builds the file here, in the browser, and hands it to the person. */
function download(fileName: string, sheets: OutSheet[]) {
  const blob = new Blob([writeWorkbook(sheets) as Uint8Array<ArrayBuffer>], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Safari can cancel the download if the URL goes away at once.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PendingWarning({ count }: { count: number }) {
  if (count === 0) return <p className="text-sm text-ink-muted">Todos los estudiantes tienen todas sus notas.</p>;
  return (
    <p className="border border-alert px-3 py-2 text-sm font-semibold">
      {count} {count === 1 ? "estudiante tiene" : "estudiantes tienen"} notas pendientes: en este archivo cuentan como 0 (o quedan vacías si no
      hay ninguna nota). Revísalas antes de reportar.
    </p>
  );
}

export default function Exportar({ loaderData }: Route.ComponentProps) {
  const { section, book } = loaderData;
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const [periodId, setPeriodId] = useState(periods[0]?.id ?? "");
  const base = `${section.subjectCode}-Gr${section.sectionNumber}-${section.termCode}`;
  const period = periods.find((p) => p.id === periodId);

  return (
    <>
      <SectionShell name={loaderData.name} section={section} current="exportar">
        <PageHeader title="Exportar notas">
          <p>Excel con el código y la nota con 2 decimales, en el orden de la MATR43. Los retirados no aparecen.</p>
        </PageHeader>

        {book.planTotal !== 10000 && (
          <p className="mt-6 border border-alert px-3 py-2 font-semibold">
            El plan de evaluación no suma 100 %: las notas de este archivo no son confiables hasta que lo ajustes.
          </p>
        )}

        {book.rows.length === 0 ? (
          <p className="mt-8 text-ink-muted">Este grupo no tiene estudiantes en la lista de clase.</p>
        ) : (
          <div className="mt-8 space-y-10">
            <section className="space-y-3" aria-labelledby="corte">
              <h2 id="corte" className="font-serif text-lg font-semibold">
                Nota de un corte
              </h2>
              {periods.length === 0 ? (
                <p className="text-ink-muted">El plan aún no tiene actividades.</p>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="export-period" className="block text-sm font-semibold">
                      Corte
                    </label>
                    <select
                      id="export-period"
                      value={periodId}
                      onChange={(e) => setPeriodId(e.currentTarget.value)}
                      className="h-12 w-full rounded-md border border-rule-strong bg-panel px-3 text-ink sm:w-64"
                    >
                      {periods.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <PendingWarning count={pendingIn(book, periodId)} />
                  <PrimaryButton type="button" onClick={() => download(`${base}-${period?.name ?? "corte"}.xlsx`, periodSheet(book, periodId))}>
                    Descargar {period?.name}
                  </PrimaryButton>
                </>
              )}
            </section>

            <section className="space-y-3" aria-labelledby="definitivas">
              <h2 id="definitivas" className="font-serif text-lg font-semibold">
                Definitivas
              </h2>
              <PendingWarning count={pendingIn(book)} />
              <PrimaryButton type="button" onClick={() => download(`${base}-definitivas.xlsx`, finalSheet(book))}>
                Descargar definitivas
              </PrimaryButton>
            </section>

            <section className="space-y-3" aria-labelledby="copia">
              <h2 id="copia" className="font-serif text-lg font-semibold">
                Copia de la sábana
              </h2>
              <p className="text-sm text-ink-muted">Una hoja con la sábana completa y una hoja por actividad con sus criterios.</p>
              <SecondaryButton type="button" className="h-12" onClick={() => download(`${base}-sabana.xlsx`, gradebookSheets(book))}>
                Descargar la sábana completa
              </SecondaryButton>
            </section>
          </div>
        )}
      </SectionShell>
    </>
  );
}
