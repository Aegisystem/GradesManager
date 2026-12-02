import { env } from "cloudflare:workers";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { data, Link, useFetcher } from "react-router";

import type { Route } from "./+types/grupos.calificar";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { activityGrade } from "~/lib/grades/activity-grade";
import { formatGrade, parseCriterionValue, valueInput } from "~/lib/grades/grade-input";
import { formatPercent } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import { getGradingSheet, saveGradeRow, type RowGrade } from "~/services/grading.server";
import { getPlan } from "~/services/plan.server";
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
    const [sheet, current] = await Promise.all([getGradingSheet(ctx, params.activityId), getPlan(ctx)]);
    return { name: user.name || user.email, section: current.section, sheet };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

export async function action({ request, params }: Route.ActionArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  let values: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(String(form.get("values") ?? "{}"));
    if (parsed && typeof parsed === "object") {
      values = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v ?? "")]));
    }
  } catch {
    return { ok: false as const, enrollmentId: "", errors: { row: "No pudimos leer las notas enviadas." } };
  }
  const enrollmentId = String(form.get("enrollmentId") ?? "");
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
    return result.ok ? { ok: true as const, enrollmentId, grade: result.row.grade } : { ok: false as const, enrollmentId, errors: result.errors };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

type Sheet = Awaited<ReturnType<typeof getGradingSheet>>;
type Row = Sheet["rows"][number];
type Criterion = Sheet["activity"]["criteria"][number];

function describeGrade(grade: RowGrade | { state: "invalid" }): string {
  if (grade.state === "pending") return "Pendiente";
  if (grade.state === "invalid") return "—";
  return formatGrade(grade.fixed);
}

/** Enter moves down the same column, Shift+Enter moves up, like a spreadsheet. */
function moveVertically(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const cell = event.currentTarget;
  const column = cell.dataset.col;
  const row = cell.closest("tr");
  const target = (event.shiftKey ? row?.previousElementSibling : row?.nextElementSibling)?.querySelector<HTMLInputElement>(
    `[data-col="${column}"]`,
  );
  (target ?? cell).focus();
  target?.select?.();
}

function GradeRow({
  row,
  criteria,
  requiresOnTime,
  locked,
  announce,
}: {
  row: Row;
  criteria: Criterion[];
  requiresOnTime: boolean;
  locked: boolean;
  announce: (message: string) => void;
}) {
  const fetcher = useFetcher<typeof action>({ key: `row-${row.enrollmentId}` });
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(criteria.map((c) => [c.id, valueInput(row.values[c.id] ?? null)])),
  );
  const [late, setLate] = useState(row.late);
  const [notSubmitted, setNotSubmitted] = useState(row.notSubmitted);
  const [feedback, setFeedback] = useState(row.feedback);
  const [dirty, setDirty] = useState(false);
  const rowRef = useRef<HTMLTableRowElement>(null);

  // Live grade with the same engine as the server.
  const parsed = criteria.map((c) => [c.id, parseCriterionValue(values[c.id] ?? "", c)] as const);
  const invalid = Object.fromEntries(parsed.filter(([, p]) => !p.ok).map(([id, p]) => [id, (p as { error: string }).error]));
  const live =
    Object.keys(invalid).length > 0
      ? ({ state: "invalid" } as const)
      : (() => {
          const result = activityGrade({
            criteria,
            values: Object.fromEntries(parsed.map(([id, p]) => [id, p.ok ? p.value : null])),
            late,
            notSubmitted,
            requiresOnTime,
          });
          return result.state === "pending"
            ? ({ state: "pending" } as const)
            : ({ state: "graded", fixed: result.grade.toFixed(2) } as const);
        })();

  const serverErrors = fetcher.data && !fetcher.data.ok ? fetcher.data.errors : {};

  function save(next?: Partial<{ late: boolean; notSubmitted: boolean }>) {
    if (locked) return;
    const payload = {
      enrollmentId: row.enrollmentId,
      values: JSON.stringify(values),
      late: String(next?.late ?? late),
      notSubmitted: String(next?.notSubmitted ?? notSubmitted),
      feedback,
    };
    fetcher.submit(payload, { method: "post" });
    setDirty(false);
  }

  useEffect(() => {
    if (!fetcher.data || fetcher.state !== "idle") return;
    if (fetcher.data.ok) announce(`${row.name}: guardado.`);
    else announce(`${row.name}: no se guardó. Revisa las celdas marcadas.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.data, fetcher.state]);

  const status =
    fetcher.state !== "idle"
      ? "Guardando…"
      : fetcher.data && !fetcher.data.ok
        ? "No se guardó"
        : dirty
          ? "Sin guardar"
          : fetcher.data?.ok
            ? "Guardado"
            : "";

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
                setValues({ ...values, [c.id]: e.currentTarget.value });
                setDirty(true);
              }}
              onKeyDown={moveVertically}
              className="h-11 w-20 border border-rule-strong bg-panel px-2 text-right tabular-nums text-ink disabled:opacity-60 aria-invalid:border-2 aria-invalid:border-alert"
            />
            {error && (
              <span id={errorId} className="mt-1 block max-w-28 text-xs font-semibold text-alert">
                {error}
              </span>
            )}
          </td>
        );
      })}
      <td className="px-2 py-2 text-center">
        <input
          type="checkbox"
          aria-label={`${row.name} entregó tarde`}
          checked={late}
          disabled={locked}
          onChange={(e) => {
            setLate(e.currentTarget.checked);
            save({ late: e.currentTarget.checked });
          }}
          className="size-5 accent-[var(--ink)]"
        />
      </td>
      <td className="px-2 py-2 text-center">
        <input
          type="checkbox"
          aria-label={`${row.name} no entregó`}
          checked={notSubmitted}
          disabled={locked}
          onChange={(e) => {
            const checked = e.currentTarget.checked;
            setNotSubmitted(checked);
            if (checked) setValues(Object.fromEntries(criteria.map((c) => [c.id, "0"])));
            save({ notSubmitted: checked });
          }}
          className="size-5 accent-[var(--ink)]"
        />
      </td>
      <td className="px-3 py-2 text-right font-semibold tabular-nums" aria-live="off">
        <span className={live.state === "pending" ? "text-ink-muted" : ""}>{describeGrade(live)}</span>
        {late && requiresOnTime && <span className="block text-xs font-normal text-ink-muted">tarde: 0</span>}
      </td>
      <td className="px-2 py-2">
        <input
          data-col="feedback"
          aria-label={`Observación para ${row.name}`}
          maxLength={2000}
          disabled={locked}
          value={feedback}
          onChange={(e) => {
            setFeedback(e.currentTarget.value);
            setDirty(true);
          }}
          onKeyDown={moveVertically}
          className="h-11 w-64 border border-rule-strong bg-panel px-2 text-ink disabled:opacity-60"
        />
        {serverErrors.feedback && <span className="mt-1 block text-xs font-semibold text-alert">{serverErrors.feedback}</span>}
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
  const locked = activity.published;
  const pending = sheet.rows.filter((r) => r.grade.state === "pending").length;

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
          <Placard tone="red" route={section.subjectCode} suffix={`GR ${section.sectionNumber}`} destination={`Calificar: ${activity.name}`} headingLevel={1} enter>
            <p>
              {activity.criteria
                .map((c) => `${c.name} ${formatPercent(c.weight)} ${c.kind === "scale" ? "(0 a 5)" : `(sobre ${valueInput(c.maxPoints)} puntos)`}`)
                .join(" · ")}
            </p>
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
          <div
            className="mt-8 overflow-x-auto border border-rule-strong"
            role="region"
            aria-label={`Notas de ${activity.name}`}
            tabIndex={0}
          >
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
                  <th scope="col" className="px-2 py-2 font-semibold">Tarde</th>
                  <th scope="col" className="px-2 py-2 font-semibold">No entregó</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Nota</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Observación</th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    <span className="sr-only">Estado</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => (
                  <GradeRow
                    key={row.enrollmentId}
                    row={row}
                    criteria={activity.criteria}
                    requiresOnTime={activity.requiresOnTime}
                    locked={locked}
                    announce={setMessage}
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
