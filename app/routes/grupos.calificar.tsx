import { env } from "cloudflare:workers";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { data, Link, useBeforeUnload, useBlocker, useFetcher, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/grupos.calificar";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { activityGrade } from "~/lib/grades/activity-grade";
import { formatGrade, parseCriterionValue, valueInput } from "~/lib/grades/grade-input";
import { formatPercent } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import { getGradingSheet, saveGradeRow } from "~/services/grading.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `Calificar ${loaderData.sheet.activity.name} · GradesManager` : "Calificar" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  return { user, ctx: { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId } };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    // getGradingSheet checks access; the header is a single read after that.
    const sheet = await getGradingSheet(ctx, params.activityId);
    const section = await getSectionHeader(ctx.db, params.sectionId);
    if (!section) throw NOT_FOUND();
    return { name: user.name || user.email, section, sheet };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

// Each row keeps its own state; saving a row must not reload the whole sheet.
export function shouldRevalidate({ formMethod, formAction, currentUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  if (formMethod?.toUpperCase() === "POST" && formAction === currentUrl.pathname) return false;
  return defaultShouldRevalidate;
}

type ActionResult = { ok: true; enrollmentId: string } | { ok: false; enrollmentId: string; errors: Record<string, string> };

export async function action({ request, params }: Route.ActionArgs): Promise<ActionResult> {
  const { user, ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  const enrollmentId = String(form.get("enrollmentId") ?? "");
  let values: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(String(form.get("values") ?? "{}"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      values = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v ?? "")]));
    }
  } catch {
    return { ok: false, enrollmentId, errors: { row: "No pudimos leer las notas enviadas." } };
  }
  try {
    const result = await saveGradeRow(
      ctx,
      params.activityId,
      enrollmentId,
      {
        values,
        late: form.get("late") === "true",
        notSubmitted: form.get("notSubmitted") === "true",
        feedback: String(form.get("feedback") ?? ""),
      },
      user.id,
    );
    return result.ok ? { ok: true, enrollmentId } : { ok: false, enrollmentId, errors: result.errors };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    // Keep the page (and every other row's unsaved edits) instead of the error screen.
    console.error("saveGradeRow failed", error);
    return { ok: false, enrollmentId, errors: { row: "No se pudo guardar. Intenta de nuevo en un momento." } };
  }
}

type Sheet = Awaited<ReturnType<typeof getGradingSheet>>;
type Row = Sheet["rows"][number];
type Criterion = Sheet["activity"]["criteria"][number];

/** Enter moves down the same column (Shift+Enter up), skipping rows where that cell is disabled. */
function moveVertically(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const column = event.currentTarget.dataset.col;
  let row = event.currentTarget.closest("tr");
  while (row) {
    row = (event.shiftKey ? row.previousElementSibling : row.nextElementSibling) as HTMLTableRowElement | null;
    const target = row?.querySelector<HTMLInputElement>(`[data-col="${column}"]`);
    if (target && !target.disabled) {
      target.focus();
      target.select();
      return;
    }
  }
}

function GradeRow({
  activityId,
  row,
  criteria,
  requiresOnTime,
  locked,
  announce,
  onDirtyChange,
}: {
  activityId: string;
  row: Row;
  criteria: Criterion[];
  requiresOnTime: boolean;
  locked: boolean;
  announce: (message: string) => void;
  onDirtyChange: (enrollmentId: string, dirty: boolean) => void;
}) {
  const fetcher = useFetcher<typeof action>({ key: `grade-${activityId}-${row.enrollmentId}` });
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(criteria.map((c) => [c.id, valueInput(row.values[c.id] ?? null)])),
  );
  const [late, setLate] = useState(row.late);
  const [notSubmitted, setNotSubmitted] = useState(row.notSubmitted);
  const [feedback, setFeedback] = useState(row.feedback);
  // Edits since the last confirmed save; a row is clean only when the server confirmed its latest version.
  const [version, setVersion] = useState(0);
  const [savedVersion, setSavedVersion] = useState(0);
  const sentVersion = useRef(0);
  const rowRef = useRef<HTMLTableRowElement>(null);
  const dirty = version !== savedVersion;

  useEffect(() => onDirtyChange(row.enrollmentId, dirty || fetcher.state !== "idle"), [dirty, fetcher.state, onDirtyChange, row.enrollmentId]);

  // Live grade with the same engine as the server.
  const parsed = criteria.map((c) => [c.id, parseCriterionValue(values[c.id] ?? "", c)] as const);
  const invalid: Record<string, string> = notSubmitted
    ? {}
    : Object.fromEntries(parsed.filter(([, p]) => !p.ok).map(([id, p]) => [id, (p as { error: string }).error]));
  const hasInvalid = Object.keys(invalid).length > 0;
  let shown = "Pendiente";
  if (hasInvalid) shown = "—";
  else {
    const result = activityGrade({
      criteria,
      values: Object.fromEntries(parsed.map(([id, p]) => [id, p.ok ? p.value : null])),
      late: requiresOnTime && late,
      notSubmitted,
      requiresOnTime,
    });
    if (result.state === "graded") shown = formatGrade(result.grade.toFixed(2));
  }

  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const serverErrors = result && !result.ok ? result.errors : {};

  function edit(apply: () => void) {
    apply();
    setVersion((v) => v + 1);
  }

  function save(flags?: Partial<{ late: boolean; notSubmitted: boolean }>) {
    if (locked) return;
    const nextNotSubmitted = flags?.notSubmitted ?? notSubmitted;
    if (hasInvalid && !nextNotSubmitted) {
      announce(`${row.name}: no se guardó. Corrige las celdas marcadas.`);
      return;
    }
    sentVersion.current = version + (flags ? 1 : 0);
    fetcher.submit(
      {
        enrollmentId: row.enrollmentId,
        values: JSON.stringify(values),
        late: String(flags?.late ?? late),
        notSubmitted: String(nextNotSubmitted),
        feedback,
      },
      { method: "post" },
    );
  }

  useEffect(() => {
    if (!result) return;
    if (result.ok) {
      setSavedVersion(sentVersion.current);
      announce(`${row.name}: guardado.`);
    } else {
      announce(result.errors.row ? `${row.name}: ${result.errors.row}` : `${row.name}: no se guardó. Revisa las celdas marcadas.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const status =
    fetcher.state !== "idle" ? "Guardando…" : result && !result.ok ? "No se guardó" : dirty ? "Sin guardar" : result?.ok ? "Guardado" : "";
  const feedbackErrorId = `err-${row.enrollmentId}-feedback`;

  return (
    <tr
      ref={rowRef}
      className="border-b border-rule align-top last:border-b-0"
      onBlur={(e) => {
        // Save when focus leaves the row, as a spreadsheet would.
        if (dirty && !rowRef.current?.contains(e.relatedTarget as Node | null)) save();
      }}
    >
      <th scope="row" className="sticky left-0 z-10 min-w-48 bg-panel px-3 py-2 text-left font-semibold">
        <span className="block">{row.name}</span>
        <span className="block text-xs font-normal text-ink-muted">{row.code}</span>
      </th>
      {criteria.map((c) => {
        const error = invalid[c.id] ?? serverErrors[c.id];
        const errorId = `err-${row.enrollmentId}-${c.id}`;
        return (
          <td key={c.id} className="px-2 py-2">
            <input
              data-col={c.id}
              inputMode="decimal"
              autoComplete="off"
              aria-label={`${c.name} de ${row.name}`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              disabled={locked || notSubmitted}
              value={values[c.id] ?? ""}
              onChange={(e) => {
                const value = e.currentTarget.value;
                edit(() => setValues((v) => ({ ...v, [c.id]: value })));
              }}
              onKeyDown={moveVertically}
              className="h-11 w-20 border border-rule-strong bg-panel px-2 text-right tabular-nums text-ink disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-alert"
            />
            {error && (
              <span id={errorId} className="mt-1 block max-w-28 text-xs font-semibold text-alert">
                {error}
              </span>
            )}
          </td>
        );
      })}
      {requiresOnTime && (
        <td className="px-2 py-2 text-center">
          <input
            type="checkbox"
            aria-label={`${row.name} entregó tarde`}
            checked={late}
            disabled={locked}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              edit(() => setLate(checked));
              save({ late: checked });
            }}
            className="size-5 accent-[var(--ink)]"
          />
        </td>
      )}
      <td className="px-2 py-2 text-center">
        <input
          type="checkbox"
          aria-label={`${row.name} no entregó`}
          checked={notSubmitted}
          disabled={locked}
          onChange={(e) => {
            const checked = e.currentTarget.checked;
            edit(() => setNotSubmitted(checked));
            save({ notSubmitted: checked });
          }}
          className="size-5 accent-[var(--ink)]"
        />
      </td>
      <td className="px-3 py-2 text-right font-semibold tabular-nums">
        <span className={shown === "Pendiente" ? "text-ink-muted" : ""}>{shown}</span>
        {notSubmitted && <span className="block text-xs font-normal text-ink-muted">no entregó: 0</span>}
        {!notSubmitted && late && requiresOnTime && <span className="block text-xs font-normal text-ink-muted">tarde: 0</span>}
      </td>
      <td className="px-2 py-2">
        <input
          data-col="feedback"
          aria-label={`Observación para ${row.name}`}
          aria-invalid={serverErrors.feedback ? true : undefined}
          aria-describedby={serverErrors.feedback ? feedbackErrorId : undefined}
          maxLength={2000}
          disabled={locked}
          value={feedback}
          onChange={(e) => {
            const value = e.currentTarget.value;
            edit(() => setFeedback(value));
          }}
          onKeyDown={moveVertically}
          className="h-11 w-64 border border-rule-strong bg-panel px-2 text-ink disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-alert"
        />
        {serverErrors.feedback && (
          <span id={feedbackErrorId} className="mt-1 block text-xs font-semibold text-alert">
            {serverErrors.feedback}
          </span>
        )}
      </td>
      <td className="px-3 py-2 text-xs text-ink-muted">
        {status}
        {serverErrors.row && <span className="block font-semibold text-alert">{serverErrors.row}</span>}
      </td>
    </tr>
  );
}

export default function Calificar({ loaderData }: Route.ComponentProps) {
  const { section, sheet } = loaderData;
  const { activity } = sheet;
  const [message, setMessage] = useState("");
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  const locked = activity.published;
  const pending = sheet.rows.filter((r) => r.grade.state === "pending").length;
  const rubricTotal = activity.criteria.reduce((sum, c) => sum + c.weight, 0);

  // A repeated message must still be announced: toggle an invisible character.
  const announce = useCallback((text: string) => setMessage((prev) => (prev === text ? `${text}​` : text)), []);
  const onDirtyChange = useCallback((id: string, dirty: boolean) => {
    setUnsaved((prev) => {
      if (prev.has(id) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  // Never lose a row: warn before closing the tab or leaving the page with unsaved rows.
  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (unsaved.size > 0) event.preventDefault();
      },
      [unsaved],
    ),
  );
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved.size > 0 && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("Hay filas sin guardar. ¿Salir de todos modos?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12">
        <p className="mb-4">
          <Link
            to={`/grupos/${section.id}/plan/actividades/${activity.id}`}
            className="inline-flex min-h-11 items-center text-sm font-semibold underline"
          >
            ← {activity.name}
          </Link>
        </p>
        <div className="max-w-3xl">
          <Placard
            tone="red"
            route={section.subjectCode}
            suffix={`GR ${section.sectionNumber}`}
            destination={`Calificar: ${activity.name}`}
            headingLevel={1}
            enter
          >
            <p>
              {activity.criteria
                .map((c) => `${c.name} ${formatPercent(c.weight)} ${c.kind === "scale" ? "(0 a 5)" : `(sobre ${valueInput(c.maxPoints)} puntos)`}`)
                .join(" · ")}
            </p>
            {activity.criteria.length > 0 && rubricTotal !== 10000 && (
              <p className="font-semibold text-alert">
                La rúbrica suma {formatPercent(rubricTotal)}, no 100 %: las notas no van de 0 a 5. Ajusta los pesos en la actividad.
              </p>
            )}
            <p className="text-sm text-ink-muted">
              Tab avanza a la siguiente celda; Enter baja en la misma columna. Cada fila se guarda al salir de ella.
              {activity.requiresOnTime ? " Esta actividad exige entrega a tiempo: una entrega tarde vale 0." : ""}
            </p>
            <p className="text-sm font-semibold">
              {pending === 0 ? "Todos los estudiantes tienen nota." : `${pending} de ${sheet.rows.length} estudiantes siguen pendientes.`}
            </p>
            {locked && (
              <p className="font-semibold text-alert">
                Esta actividad ya está publicada. Las modificaciones con motivo llegan en una próxima versión.
              </p>
            )}
          </Placard>
        </div>

        {activity.criteria.length === 0 ? (
          <p className="mt-8 font-semibold text-alert">
            Esta actividad no tiene rúbrica. Agrega al menos un criterio en{" "}
            <Link to={`/grupos/${section.id}/plan/actividades/${activity.id}`} className="underline">
              la actividad
            </Link>
            .
          </p>
        ) : (
          <div className="mt-8 overflow-x-auto border border-rule-strong" role="region" aria-label={`Notas de ${activity.name}`} tabIndex={0}>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-rule-strong bg-panel text-left">
                  <th scope="col" className="sticky left-0 z-10 bg-panel px-3 py-2 font-semibold">
                    Estudiante
                  </th>
                  {activity.criteria.map((c) => (
                    <th key={c.id} scope="col" className="px-2 py-2 font-semibold">
                      {c.name}
                      <span className="block text-xs font-normal text-ink-muted">
                        {formatPercent(c.weight)} · {c.kind === "scale" ? "0–5" : `/${valueInput(c.maxPoints)}`}
                      </span>
                    </th>
                  ))}
                  {activity.requiresOnTime && (
                    <th scope="col" className="px-2 py-2 font-semibold">
                      Tarde
                    </th>
                  )}
                  <th scope="col" className="px-2 py-2 font-semibold">
                    No entregó
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Nota
                  </th>
                  <th scope="col" className="px-2 py-2 font-semibold">
                    Observación
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    <span className="sr-only">Estado</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => (
                  <GradeRow
                    key={row.enrollmentId}
                    activityId={activity.id}
                    row={row}
                    criteria={activity.criteria}
                    requiresOnTime={activity.requiresOnTime}
                    locked={locked}
                    announce={announce}
                    onDirtyChange={onDirtyChange}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {message}
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
