import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";
import { Link, useFetcher } from "react-router";

import type { Route } from "./+types/grupos.nuevo";
import { Notice, PrimaryButton } from "~/components/form";
import { Panel } from "~/components/panel";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { parseMatr43, type Matr43Block } from "~/lib/matr43/matr43";
import { readWorkbook } from "~/lib/matr43/xlsx";
import { parseImportRequest } from "~/lib/roster-import";
import { importRoster, listMySections, type ImportStatus } from "~/services/sections.server";
import { listTerms } from "~/services/terms.server";
import { requireAllowed } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Cargar lista de clase · GradesManager" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { user, actor } = await requireAllowed(request, "createSection");
  const db = getDb(env.DB);
  const [terms, mine] = await Promise.all([
    listTerms(db),
    listMySections(db, actor, { email: user.email, emailVerified: true }, { includeEnrolled: false }),
  ]);
  return {
    name: user.name || user.email,
    isTeacher: actor.isTeacher,
    termCodes: terms.map((t) => t.code),
    // "2027A|22A57|01" → students already on the roster.
    mine: Object.fromEntries(mine.teaching.map((s) => [`${s.termCode}|${s.subjectCode}|${s.sectionNumber}`, s.students])),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { user, actor } = await requireAllowed(request, "createSection");
  const form = await request.formData();
  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    return { ok: false as const, error: "No pudimos leer los grupos enviados." };
  }
  const parsed = parseImportRequest(payload);
  if (!parsed.ok) return { ok: false as const, error: parsed.error };
  const results = await importRoster(getDb(env.DB), actor, user.email, parsed.blocks);
  return { ok: true as const, results };
}

const STATUS_TEXT: Record<ImportStatus, string> = {
  created: "Grupo creado con su lista de clase.",
  filled: "Lista de clase cargada en el grupo que ya existía.",
  "already-has-roster": "Este grupo ya tiene lista de clase; no se cambió. Para actualizarla, abre el grupo y usa «Actualizar desde la MATR43».",
  "unknown-term": "El periodo no existe. Pídele al administrador que lo cree.",
  "owned-by-other": "Otro docente ya creó este grupo.",
  "not-a-teacher": "Para crear grupos necesitas que el administrador te invite como docente.",
};

const keyOf = (b: { termCode: string | null; subjectCode: string; sectionNumber: string }) =>
  `${b.termCode}|${b.subjectCode}|${b.sectionNumber}`;

export default function NuevoGrupo({ loaderData }: Route.ComponentProps) {
  const fetcher = useFetcher<typeof action>();
  const [blocks, setBlocks] = useState<Matr43Block[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [readError, setReadError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const termCodes = new Set(loaderData.termCodes);

  function blockProblem(b: Matr43Block): string | null {
    if (!b.termCode) return "No encontramos el periodo en el archivo.";
    if (!termCodes.has(b.termCode)) return `El periodo ${b.termCode} no existe. Pídele al administrador que lo cree.`;
    if ((loaderData.mine[keyOf(b)] ?? 0) > 0) return "Ya tienes este grupo. Para actualizar su lista, ábrelo y usa «Actualizar desde la MATR43».";
    if (b.students.length === 0) return "El bloque no tiene estudiantes.";
    return null;
  }

  async function readFile(file: File | undefined) {
    setReadError(null);
    setBlocks(null);
    if (!file) return;
    setReading(true);
    try {
      // Read here, in the browser: only code, name and email leave this computer.
      const found = parseMatr43(readWorkbook(new Uint8Array(await file.arrayBuffer())));
      if (found.length === 0) {
        setReadError("No encontramos grupos en este archivo. Revisa que sea el reporte MATR43 en formato .xlsx.");
      } else {
        setBlocks(found);
        setSelected(new Set(found.filter((b) => blockProblem(b) === null).map(keyOf)));
      }
    } catch {
      setReadError("No pudimos leer el archivo. Descarga otra vez el reporte MATR43 en formato .xlsx.");
    } finally {
      setReading(false);
    }
  }

  function submit() {
    if (!blocks) return;
    const chosen = blocks
      .filter((b) => selected.has(keyOf(b)))
      .map((b) => ({
        termCode: b.termCode,
        subjectCode: b.subjectCode,
        subjectName: b.subjectName,
        sectionNumber: b.sectionNumber,
        teacherName: b.teacherName,
        students: b.students.map(({ code, name, email }) => ({ code, name, email })),
      }));
    fetcher.submit({ payload: JSON.stringify({ blocks: chosen }) }, { method: "post" });
  }

  const sending = fetcher.state !== "idle";
  const result = fetcher.data;

  // After an import the page data reloads: drop blocks that can no longer be loaded, and announce the result.
  useEffect(() => {
    if (!blocks) return;
    setSelected((prev) => new Set([...prev].filter((key) => {
      const b = blocks.find((x) => keyOf(x) === key);
      return b !== undefined && blockProblem(b) === null;
    })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaderData]);
  useEffect(() => {
    if (result?.ok) resultsHeading.current?.focus();
  }, [result]);

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <Panel title="Lista de clase desde la MATR43" headingLevel={1}>
          {!loaderData.isTeacher ? (
            <p>
              Para crear grupos necesitas que el administrador te invite como docente. Si eres el
              administrador, invítate en <Link to="/admin/docentes" className="underline">Docentes</Link>.
            </p>
          ) : (
            <>
              <p>
                Descarga el reporte MATR43 del sistema académico y súbelo aquí. Un archivo puede traer
                varios grupos; eliges cuáles cargar.
              </p>
              <p className="text-sm text-ink-muted">
                El archivo se lee en tu navegador. Solo se envían el código, el nombre y el correo de
                cada estudiante; el número de identificación y el celular no salen de tu computador.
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
                  className="block w-full rounded-md border border-rule-strong bg-panel p-2 text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded file:border file:border-rule-strong file:bg-subtle file:px-3 file:font-semibold file:text-ink"
                />
                {reading && <p className="text-sm text-ink-muted">Leyendo el archivo…</p>}
                {readError && (
                  <p id="matr43-error" role="alert" className="text-sm font-semibold text-alert">
                    {readError}
                  </p>
                )}
              </div>
            </>
          )}
        </Panel>

        {blocks && (
          <section className="mt-8 space-y-4" aria-labelledby="bloques">
            <h2 id="bloques" className="font-serif text-lg font-semibold">
              Grupos en el archivo ({blocks.length})
            </h2>
            <ul className="border-t border-rule">
              {blocks.map((b) => {
                const key = keyOf(b);
                const problem = blockProblem(b);
                const id = `bloque-${key}`;
                return (
                  <li key={key} className="border-b border-rule py-3">
                    <div className="flex items-start gap-3">
                      <input
                        id={id}
                        type="checkbox"
                        className="mt-1 size-5 accent-[var(--ink)]"
                        disabled={problem !== null}
                        checked={selected.has(key)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.currentTarget.checked) next.add(key);
                          else next.delete(key);
                          setSelected(next);
                        }}
                      />
                      <label htmlFor={id} className="min-w-0 flex-1">
                        <span className="font-semibold">
                          {b.subjectCode} · GR {b.sectionNumber}
                        </span>
                        <span className="block font-semibold">{b.subjectName}</span>
                        <span className="block text-sm text-ink-muted">
                          Periodo {b.termCode ?? "desconocido"} · {b.students.length} estudiantes
                          {b.teacherName ? ` · ${b.teacherName}` : ""}
                        </span>
                        {b.skipped > 0 && (
                          <span className="block text-sm font-semibold text-alert">
                            {b.skipped === 1
                              ? "1 fila de la lista no se pudo leer (le falta código, nombre o correo). Revísala en el archivo."
                              : `${b.skipped} filas de la lista no se pudieron leer (les falta código, nombre o correo). Revísalas en el archivo.`}
                          </span>
                        )}
                        {problem && <span className="block text-sm font-semibold text-alert">{problem}</span>}
                      </label>
                    </div>
                    {b.students.length > 0 && (
                      <details className="mt-2 pl-8">
                        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
                          Ver estudiantes
                        </summary>
                        <ol className="mt-1 list-decimal space-y-0.5 pl-6 text-sm">
                          {b.students.map((s) => (
                            <li key={s.code}>
                              {s.name} · {s.code} · {s.email}
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            <PrimaryButton type="button" onClick={submit} disabled={sending || selected.size === 0}>
              {sending ? "Cargando…" : `Cargar ${selected.size} ${selected.size === 1 ? "grupo" : "grupos"}`}
            </PrimaryButton>
          </section>
        )}

        <div className="mt-6 space-y-3">
          <Notice tone="error">{result && !result.ok ? result.error : undefined}</Notice>
          {result?.ok && (
            <section aria-labelledby="resultado" className="space-y-2">
              <h2 id="resultado" ref={resultsHeading} tabIndex={-1} className="font-serif text-lg font-semibold">
                Resultado
              </h2>
              <ul className="border-t border-rule">
                {result.results.map((r) => (
                  <li key={keyOf(r)} className="border-b border-rule py-2">
                    <span className="font-semibold">
                      {r.subjectCode} · Gr {r.sectionNumber} · {r.termCode}:
                    </span>{" "}
                    {STATUS_TEXT[r.status]}
                  </li>
                ))}
              </ul>
              <Link to="/inicio" className="inline-flex min-h-11 items-center font-semibold underline">
                Ver tus grupos
              </Link>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
