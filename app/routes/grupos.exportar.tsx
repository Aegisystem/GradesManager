import { env } from "cloudflare:workers";
import { useState, type ReactNode } from "react";
import { data, useSearchParams } from "react-router";

import type { Route } from "./+types/grupos.exportar";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { formatMoment } from "~/lib/dates";
import { activityDoc, finalDoc, gradebookDoc, pendingIn, periodDoc, type ExportDoc, type SectionInfo } from "~/lib/export/document";
import { writeWorkbook } from "~/lib/export/xlsx-write";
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

// Characters some systems refuse in file names.
const fileSafe = (name: string) => name.replace(/[\\/:*?"<>|]+/g, "-").trim();

/** Hands a file built here, in the browser, to the person. */
function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileSafe(fileName);
  link.click();
  // Safari can cancel the download if the URL goes away at once.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SheetIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
      <rect x="2.5" y="2.5" width="11" height="11" rx="1" />
      <path d="M2.5 6.2h11M2.5 9.8h11M6.5 6.2v7.3" />
    </svg>
  );
}

function PageIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round">
      <path d="M3.5 1.8h6l3 3v9.4h-9z" />
      <path d="M9.5 1.8v3h3M5.8 8h4.4M5.8 10.4h4.4M5.8 12.8h2.6" />
    </svg>
  );
}

// Only the browser builds PDFs: the constant SSR flag keeps jsPDF out of the Worker bundle.
const loadPdfWriter = () => (import.meta.env.SSR ? Promise.reject(new Error("PDFs are built in the browser")) : import("~/lib/export/pdf-write"));

const BUTTON =
  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-rule-strong bg-panel px-3.5 text-sm font-semibold text-ink hover:bg-subtle disabled:cursor-wait disabled:opacity-70";

/** The two ways out for one document. Both build the file in the browser from the same model. */
function Downloads({ what, make }: { what: string; make: () => ExportDoc }) {
  const [busy, setBusy] = useState<"excel" | "pdf" | null>(null);
  const [error, setError] = useState<string>();

  async function run(kind: "excel" | "pdf") {
    setBusy(kind);
    setError(undefined);
    try {
      const doc = make();
      if (kind === "excel") {
        const bytes = writeWorkbook(doc) as Uint8Array<ArrayBuffer>;
        save(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${doc.fileName}.xlsx`);
      } else {
        const { writePdf } = await loadPdfWriter();
        save(await writePdf(doc, { generatedAt: formatMoment(new Date()) }), `${doc.fileName}.pdf`);
      }
    } catch (e) {
      console.error("export failed", e);
      setError(kind === "pdf" ? "No se pudo crear el PDF. Revisa tu conexión e intenta de nuevo." : "No se pudo crear el archivo de Excel. Intenta de nuevo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2 sm:text-right">
      <div className="flex flex-wrap gap-2 sm:justify-end">
        <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => run("excel")} aria-label={`Descargar ${what} en Excel`}>
          <SheetIcon />
          {busy === "excel" ? "Creando…" : "Excel"}
        </button>
        <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => run("pdf")} aria-label={`Descargar ${what} en PDF`}>
          <PageIcon />
          {busy === "pdf" ? "Creando…" : "PDF"}
        </button>
      </div>
      <p role="status" className="text-sm font-semibold text-alert empty:hidden">
        {error}
      </p>
    </div>
  );
}

/** What is still Pending behind a document (ADR 0003: warn, don't block). */
function Pending({ count, activity = false }: { count: number; activity?: boolean }) {
  if (count === 0) return <p className="text-sm text-ink-muted">Todos tienen su nota.</p>;
  return (
    <p className="text-sm font-semibold text-alert">
      {activity
        ? `${count} ${count === 1 ? "estudiante sigue pendiente" : "estudiantes siguen pendientes"}.`
        : `${count} ${count === 1 ? "estudiante tiene" : "estudiantes tienen"} notas pendientes: lo que falta cuenta como 0.`}
    </p>
  );
}

const SELECT = "h-10 w-full rounded-md border border-rule-strong bg-panel px-3 text-sm text-ink sm:w-72";

/** One document per row: what it is on the left, the choice and the two formats on the right. */
function Doc({ title, id, children, picker, downloads }: { title: string; id: string; children: ReactNode; picker?: ReactNode; downloads: ReactNode }) {
  return (
    <li className="grid gap-x-8 gap-y-3 border-b border-rule py-5 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0 space-y-1">
        <h2 id={id} className="font-serif text-lg leading-snug font-semibold">
          {title}
        </h2>
        {children}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between lg:justify-end">
        {picker}
        {downloads}
      </div>
    </li>
  );
}

export default function Exportar({ loaderData }: Route.ComponentProps) {
  const { section, book } = loaderData;
  const info: SectionInfo = section;
  const periods = book.periods.filter((p) => p.categories.length > 0);
  const activities = periods.flatMap((p) => p.categories.flatMap((c) => c.activities.map((a) => ({ ...a, periodId: p.id }))));
  const [params] = useSearchParams();
  const asked = params.get("actividad");
  const [activityId, setActivityId] = useState(activities.some((a) => a.id === asked) ? asked! : (activities[0]?.id ?? ""));
  const [periodId, setPeriodId] = useState(periods[0]?.id ?? "");
  const activity = activities.find((a) => a.id === activityId);
  const period = periods.find((p) => p.id === periodId);
  const activityPending = activity ? book.rows.filter((r) => r.activities[activity.id] == null && !r.exempt.includes(activity.id)).length : 0;

  return (
    <>
      <SectionShell name={loaderData.name} section={section} current="exportar">
        <PageHeader title="Exportar notas">
          <p>En Excel o en PDF, en el orden de la MATR43. Los retirados no aparecen.</p>
        </PageHeader>

        {book.planTotal !== 10000 && (
          <p className="mt-6 rounded-md border border-alert px-3 py-2 text-sm font-semibold text-alert">
            El plan de evaluación no suma 100 %: las notas exportadas no son confiables hasta que lo ajustes.
          </p>
        )}

        {book.rows.length === 0 ? (
          <p className="mt-8 text-ink-muted">Este grupo no tiene estudiantes en la lista de clase.</p>
        ) : periods.length === 0 ? (
          <p className="mt-8 text-ink-muted">El plan aún no tiene actividades.</p>
        ) : (
          <ul className="mt-2">
            <Doc
              id="doc-actividad"
              title="Notas de una actividad"
              picker={
                <select aria-labelledby="doc-actividad" value={activityId} onChange={(e) => setActivityId(e.currentTarget.value)} className={SELECT}>
                  {periods.map((p) => (
                    <optgroup key={p.id} label={p.name}>
                      {activities
                        .filter((a) => a.periodId === p.id)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                            {a.published ? "" : " (sin publicar)"}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              }
              downloads={<Downloads what={`las notas de ${activity?.name ?? "la actividad"}`} make={() => activityDoc(book, info, activityId)} />}
            >
              <p className="text-sm text-ink-muted">Cada estudiante con sus criterios, Tarde, No entregó, No cuenta, la nota y la observación.</p>
              <Pending count={activityPending} activity />
            </Doc>

            <Doc
              id="doc-corte"
              title="Nota de un corte"
              picker={
                <select aria-labelledby="doc-corte" value={periodId} onChange={(e) => setPeriodId(e.currentTarget.value)} className={SELECT}>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              }
              downloads={<Downloads what={`las notas del ${period?.name ?? "corte"}`} make={() => periodDoc(book, info, periodId)} />}
            >
              <p className="text-sm text-ink-muted">Código, nombre, la nota de cada parte del plan y la del corte, con 2 decimales. Lista para reportar.</p>
              <Pending count={pendingIn(book, periodId)} />
            </Doc>

            <Doc id="doc-definitivas" title="Definitivas" downloads={<Downloads what="las definitivas" make={() => finalDoc(book, info)} />}>
              <p className="text-sm text-ink-muted">La nota de cada corte, los puntos ganados, la definitiva y la pérdida por inasistencia.</p>
              <Pending count={pendingIn(book)} />
            </Doc>

            <Doc id="doc-sabana" title="Sábana completa" downloads={<Downloads what="la sábana completa" make={() => gradebookDoc(book, info)} />}>
              <p className="text-sm text-ink-muted">
                Excel: toda la sábana en una hoja y una hoja por actividad. PDF: un resumen y el detalle de cada corte.
              </p>
            </Doc>
          </ul>
        )}
      </SectionShell>
    </>
  );
}
