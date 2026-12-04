import { useState } from "react";

import type { ExportBook, ExportDoc, SectionInfo } from "~/lib/export/document";
import { writeWorkbook } from "~/lib/export/xlsx-write";
import { formatMoment } from "~/lib/dates";

/** What every teacher export is built from (grupos.exportar.datos.ts). */
export type ExportData = { section: SectionInfo; book: ExportBook };

/** Reads the section's gradebook in detail, only when someone asks for a file. */
export async function fetchExport(sectionId: string): Promise<ExportData> {
  const response = await fetch(`/grupos/${sectionId}/exportar/datos`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`export data: ${response.status}`);
  return response.json();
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

// Only the browser builds PDFs: the constant SSR flag keeps jsPDF out of the Worker bundle.
const loadPdfWriter = () => (import.meta.env.SSR ? Promise.reject(new Error("PDFs are built in the browser")) : import("~/lib/export/pdf-write"));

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

const BUTTON =
  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-rule-strong bg-panel px-3.5 text-sm font-semibold text-ink hover:bg-subtle disabled:cursor-wait disabled:opacity-70";

type Format = "excel" | "pdf";

/**
 * Download buttons for one document. The file is built in the browser from
 * the same model in both formats; `make` may fetch what it needs first.
 */
export function ExportButtons({
  what,
  make,
  formats = ["excel", "pdf"],
  align = "end",
}: {
  /** For screen readers: "Descargar {what} en Excel". */
  what: string;
  make: () => ExportDoc | Promise<ExportDoc>;
  formats?: Format[];
  align?: "start" | "end";
}) {
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState<string>();

  async function run(kind: Format) {
    setBusy(kind);
    setError(undefined);
    try {
      const doc = await make();
      if (kind === "excel") {
        const bytes = writeWorkbook(doc) as Uint8Array<ArrayBuffer>;
        save(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${doc.fileName}.xlsx`);
      } else {
        const { writePdf } = await loadPdfWriter();
        save(await writePdf(doc, { generatedAt: formatMoment(new Date()) }), `${doc.fileName}.pdf`);
      }
    } catch (e) {
      console.error("export failed", e);
      setError(`No se pudo crear el ${kind === "pdf" ? "PDF" : "archivo de Excel"}. Revisa tu conexión e intenta de nuevo.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={`space-y-2 ${align === "end" ? "sm:text-right" : ""}`}>
      <div className={`flex flex-wrap gap-2 ${align === "end" ? "sm:justify-end" : ""}`}>
        {formats.map((kind) => (
          <button
            key={kind}
            type="button"
            className={BUTTON}
            disabled={busy !== null}
            onClick={() => run(kind)}
            aria-label={`Descargar ${what} en ${kind === "pdf" ? "PDF" : "Excel"}`}
          >
            {kind === "pdf" ? <PageIcon /> : <SheetIcon />}
            {/* Beside its pair the format is enough; alone, the button says what it does. */}
            {busy === kind ? "Creando…" : `${formats.length === 1 ? "Descargar en " : ""}${kind === "pdf" ? "PDF" : "Excel"}`}
          </button>
        ))}
      </div>
      <p role="status" className="text-sm font-semibold text-alert empty:hidden">
        {error}
      </p>
    </div>
  );
}
