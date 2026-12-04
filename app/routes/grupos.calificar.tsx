import { env } from "cloudflare:workers";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { data, Link, useBeforeUnload, useBlocker, useFetcher, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/grupos.calificar";
import { ExportButtons, fetchExport } from "~/components/export-buttons";
import { Notice, PrimaryButton, SecondaryButton } from "~/components/form";
import { Panel } from "~/components/panel";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { displayName } from "~/lib/display-name";
import { activityDoc } from "~/lib/export/document";
import { activityGrade } from "~/lib/grades/activity-grade";
import { formatGrade, parseCriterionValue, valueInput } from "~/lib/grades/grade-input";
import { PUBLISHED_ROW_ERROR } from "~/lib/grades/messages";
import { formatPercent } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import { clearOverride, getGradingSheet, saveGradeRow, saveTeamRow } from "~/services/grading.server";
import { isPlanComplete } from "~/services/plan.server";
import { publishActivity } from "~/services/publishing.server";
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
    const [section, planComplete] = await Promise.all([
      getSectionHeader(ctx.db, params.sectionId),
      // Only someone who can still publish needs to know whether the plan allows it.
      sheet.mayPublish && !sheet.activity.published ? isPlanComplete(ctx.db, params.sectionId) : true,
    ]);
    if (!section) throw NOT_FOUND();
    return { name: user.name || user.email, section, sheet, planComplete };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

// Each row keeps its own state; saving a row must not reload the whole sheet. Publishing does reload it, to lock it.
export function shouldRevalidate({ formMethod, formAction, formData, currentUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const intent = formData?.get("intent");
  // Publishing locks the sheet; a team grade or a cleared Override changes several rows: reload.
  if (intent === "publish" || intent === "team" || intent === "clear-override") return true;
  if (formMethod?.toUpperCase() === "POST" && formAction === currentUrl.pathname) return false;
  return defaultShouldRevalidate;
}

type GradeResult = { ok: true; enrollmentId: string } | { ok: false; enrollmentId: string; errors: Record<string, string> };
type PublishOutcome = { intent: "publish"; ok: true; pending: number } | { intent: "publish"; ok: false; error: string };
type TeamOutcome =
  | { intent: "team"; ok: true; skipped: string[]; refused: string[] }
  | { intent: "team"; ok: false; errors: Record<string, string> };

export async function action({ request, params }: Route.ActionArgs): Promise<GradeResult | PublishOutcome | TeamOutcome> {
  const { user, ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  if (form.get("intent") === "team" || form.get("intent") === "clear-override") {
    try {
      if (form.get("intent") === "clear-override") {
        const cleared = await clearOverride(ctx, params.activityId, String(form.get("enrollmentId") ?? ""));
        return cleared.ok ? { intent: "team", ok: true, skipped: [], refused: [] } : { intent: "team", ok: false, errors: { row: cleared.error } };
      }
      let values: Record<string, string> = {};
      try {
        values = JSON.parse(String(form.get("values") ?? "{}"));
      } catch {
        return { intent: "team", ok: false, errors: { row: "No pudimos leer las notas enviadas." } };
      }
      const result = await saveTeamRow(
        ctx,
        params.activityId,
        String(form.get("teamId") ?? ""),
        {
          values,
          late: form.get("late") === "true",
          notSubmitted: form.get("notSubmitted") === "true",
          feedback: String(form.get("feedback") ?? ""),
          reason: form.has("reason") ? String(form.get("reason")) : undefined,
        },
        user.id,
      );
      return result.ok
        ? { intent: "team", ok: true, skipped: result.skipped, refused: result.refused }
        : { intent: "team", ok: false, errors: result.errors };
    } catch (error) {
      if (error instanceof Forbidden) throw NOT_FOUND();
      throw error;
    }
  }
  if (form.get("intent") === "publish") {
    try {
      return { intent: "publish", ...(await publishActivity(ctx, params.activityId, user.id)) };
    } catch (error) {
      if (error instanceof Forbidden) throw NOT_FOUND();
      console.error("publishActivity failed", error);
      return { intent: "publish", ok: false, error: "No se pudo publicar. Intenta de nuevo en un momento." };
    }
  }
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
        exempt: form.get("exempt") === "true",
        feedback: String(form.get("feedback") ?? ""),
        reason: form.has("reason") ? String(form.get("reason")) : undefined,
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

// The sticky name column keeps its own 1px edge, so scrolled cells never slide under it unruled.
const STICKY_EDGE = "after:absolute after:inset-y-0 after:right-0 after:border-r after:border-rule-strong";

function toggled(set: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  if (set.has(id) === on) return set;
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** "1 de 30 estudiantes sigue pendiente." / "3 de 30 estudiantes siguen pendientes." */
function pendingLine(pending: number, total: number) {
  return `${pending} de ${total} ${total === 1 ? "estudiante" : "estudiantes"} ${pending === 1 ? "sigue pendiente" : "siguen pendientes"}.`;
}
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

type RowStatus = "saving" | "unsaved" | null;

function GradeRow({
  activityId,
  row,
  criteria,
  requiresOnTime,
  published,
  closed,
  announce,
  onStatusChange,
  onPendingChange,
  inGroup,
}: {
  closed: boolean;
  activityId: string;
  row: Row;
  criteria: Criterion[];
  requiresOnTime: boolean;
  /** Only an activity in a group can be Exempt («No cuenta») for a student. */
  inGroup: boolean;
  published: boolean;
  announce: (message: string) => void;
  onStatusChange: (enrollmentId: string, status: RowStatus) => void;
  onPendingChange: (enrollmentId: string, pending: boolean) => void;
}) {
  const fetcher = useFetcher<GradeResult>({ key: `grade-${activityId}-${row.enrollmentId}` });
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(criteria.map((c) => [c.id, valueInput(row.values[c.id] ?? null)])),
  );
  const [late, setLate] = useState(row.late);
  const [notSubmitted, setNotSubmitted] = useState(row.notSubmitted);
  const [exempt, setExempt] = useState(row.exempt);
  const [feedback, setFeedback] = useState(row.feedback);
  // Edits since the last confirmed save; a row is clean only when the server confirmed its latest version.
  const [version, setVersion] = useState(0);
  const [savedVersion, setSavedVersion] = useState(0);
  const sentVersion = useRef(0);
  const rowRef = useRef<HTMLTableRowElement>(null);
  const dirty = version !== savedVersion;
  // After publishing, only a student who is still Pending can get a grade (their first one, ADR 0003).
  const [pendingOnServer, setPendingOnServer] = useState(row.grade.state === "pending");
  const sentPending = useRef(pendingOnServer);
  // Any other published grade changes only as an Amendment: «Modificar» unlocks the row and asks for the reason.
  const amendable = published && !pendingOnServer && !closed;
  const [amending, setAmending] = useState(false);
  const [reason, setReason] = useState("");
  const locked = closed || (amendable && !amending);
  // The row as the server last confirmed it, so «Cancelar» can put it back.
  const saved = useRef({ values, late, notSubmitted, exempt, feedback });
  const sent = useRef(saved.current);
  // A team grade can reach this row from the server: take it, unless the teacher is editing the row right now.
  const serverRow = JSON.stringify([row.values, row.late, row.notSubmitted, row.exempt, row.feedback, row.grade]);
  const lastServerRow = useRef(serverRow);
  useEffect(() => {
    if (serverRow === lastServerRow.current) return;
    lastServerRow.current = serverRow;
    if (version !== savedVersion || amending || fetcher.state !== "idle") return;
    const fresh = {
      values: Object.fromEntries(criteria.map((c) => [c.id, valueInput(row.values[c.id] ?? null)])),
      late: row.late,
      notSubmitted: row.notSubmitted,
      exempt: row.exempt,
      feedback: row.feedback,
    };
    setValues(fresh.values);
    setLate(fresh.late);
    setNotSubmitted(fresh.notSubmitted);
    setExempt(fresh.exempt);
    setFeedback(fresh.feedback);
    saved.current = fresh;
    setPendingOnServer(row.grade.state === "pending");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverRow]);

  const rowStatus: RowStatus = fetcher.state !== "idle" ? "saving" : dirty ? "unsaved" : null;
  useEffect(() => onStatusChange(row.enrollmentId, rowStatus), [rowStatus, onStatusChange, row.enrollmentId]);
  useEffect(() => () => onStatusChange(row.enrollmentId, null), [onStatusChange, row.enrollmentId]);

  // Live grade with the same engine as the server.
  const parsed = criteria.map((c) => [c.id, parseCriterionValue(values[c.id] ?? "", c)] as const);
  // Not Submitted and Exempt leave the criteria as they are, so their cells are not checked.
  const invalid: Record<string, string> = notSubmitted || exempt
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
      exempt,
      requiresOnTime,
    });
    if (result.state === "graded") shown = formatGrade(result.grade.toFixed(2));
    else if (result.state === "exempt") shown = "No cuenta";
  }
  // A row with an invalid cell has no grade yet either.
  const pendingHere = shown === "Pendiente" || hasInvalid;
  useEffect(() => onPendingChange(row.enrollmentId, pendingHere), [pendingHere, onPendingChange, row.enrollmentId]);
  useEffect(() => () => onPendingChange(row.enrollmentId, false), [onPendingChange, row.enrollmentId]);

  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const serverErrors = result && !result.ok ? result.errors : {};

  function edit(apply: () => void) {
    apply();
    setVersion((v) => v + 1);
  }

  function save(flags?: Partial<{ late: boolean; notSubmitted: boolean; exempt: boolean }>, withReason?: string) {
    if (locked) return;
    // While amending, nothing saves on its own: only «Guardar modificación» does, with the reason.
    if (amending && withReason === undefined) return;
    const nextNotSubmitted = flags?.notSubmitted ?? notSubmitted;
    const nextExempt = flags?.exempt ?? exempt;
    if (hasInvalid && !nextNotSubmitted && !nextExempt) {
      announce(`${row.name}: no se guardó. Corrige las celdas marcadas.`);
      return;
    }
    sentVersion.current = version + (flags ? 1 : 0);
    const nextGrade = activityGrade({
      criteria,
      values: Object.fromEntries(parsed.map(([id, p]) => [id, p.ok ? p.value : null])),
      late: requiresOnTime && (flags?.late ?? late),
      notSubmitted: nextNotSubmitted,
      exempt: nextExempt,
      requiresOnTime,
    });
    sentPending.current = nextGrade.state === "pending";
    sent.current = { values, late: flags?.late ?? late, notSubmitted: nextNotSubmitted, exempt: nextExempt, feedback };
    fetcher.submit(
      {
        enrollmentId: row.enrollmentId,
        values: JSON.stringify(values),
        late: String(flags?.late ?? late),
        notSubmitted: String(nextNotSubmitted),
        exempt: String(nextExempt),
        feedback,
        ...(withReason !== undefined ? { reason: withReason } : {}),
      },
      { method: "post" },
    );
  }

  useEffect(() => {
    if (!result) return;
    if (result.ok) {
      setSavedVersion(sentVersion.current);
      setPendingOnServer(sentPending.current);
      saved.current = sent.current;
      if (amending) {
        setAmending(false);
        setReason("");
        announce(`${row.name}: modificación guardada.`);
      } else announce(`${row.name}: guardado.`);
    } else {
      if (result.errors.row === PUBLISHED_ROW_ERROR) setPendingOnServer(false);
      announce(
        result.errors.row
          ? `${row.name}: ${result.errors.row}`
          : result.errors.reason
            ? `${row.name}: ${result.errors.reason}`
            : `${row.name}: no se guardó. Revisa las celdas marcadas.`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const status =
    fetcher.state !== "idle" ? "Guardando…" : result && !result.ok ? "No se guardó" : dirty ? "Sin guardar" : result?.ok ? "Guardado" : "";
  const feedbackErrorId = `err-${row.enrollmentId}-feedback`;
  const reasonId = `reason-${row.enrollmentId}`;

  function cancelAmendment() {
    const back = saved.current;
    setValues(back.values);
    setLate(back.late);
    setNotSubmitted(back.notSubmitted);
    setExempt(back.exempt);
    setFeedback(back.feedback);
    setVersion(savedVersion);
    setAmending(false);
    setReason("");
  }

  return (
    <tr
      ref={rowRef}
      className="border-b border-rule align-top last:border-b-0"
      onBlur={(e) => {
        // Save when focus leaves the row, as a spreadsheet would.
        if (dirty && !amending && !rowRef.current?.contains(e.relatedTarget as Node | null)) save();
      }}
    >
      <th scope="row" className={`sticky left-0 z-10 min-w-48 bg-panel px-3 py-2 text-left font-semibold ${STICKY_EDGE}`}>
        <span className="block">{displayName(row.name)}</span>
        <span className="block text-xs font-normal text-ink-muted">{row.code}</span>
        {row.override && <OverrideBadge enrollmentId={row.enrollmentId} name={row.name} disabled={locked} />}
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
              disabled={locked || notSubmitted || exempt}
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
            disabled={locked || exempt}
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
          disabled={locked || exempt}
          onChange={(e) => {
            const checked = e.currentTarget.checked;
            edit(() => setNotSubmitted(checked));
            save({ notSubmitted: checked });
          }}
          className="size-5 accent-[var(--ink)]"
        />
      </td>
      {inGroup && (
        <td className="px-2 py-2 text-center">
          <input
            type="checkbox"
            aria-label={`${row.name}: no cuenta para su promedio`}
            checked={exempt}
            disabled={locked}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              edit(() => setExempt(checked));
              save({ exempt: checked });
            }}
            className="size-5 accent-[var(--ink)]"
          />
        </td>
      )}
      <td className="px-3 py-2 text-right font-semibold tabular-nums">
        <span className={`whitespace-nowrap ${shown === "Pendiente" || exempt ? "text-ink-muted" : ""}`}>{shown}</span>
        {exempt && <span className="block text-xs font-normal text-ink-muted">fuera del promedio</span>}
        {!exempt && notSubmitted && <span className="block text-xs font-normal text-ink-muted">no entregó: 0</span>}
        {!exempt && !notSubmitted && late && requiresOnTime && <span className="block text-xs font-normal text-ink-muted">tarde: 0</span>}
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
        {amendable && !amending && (
          <button
            type="button"
            onClick={() => setAmending(true)}
            className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink underline"
            aria-label={`Modificar la nota de ${row.name}`}
          >
            Modificar
          </button>
        )}
        {amending && (
          <div className="w-64 space-y-2">
            <label htmlFor={reasonId} className="block text-sm font-semibold text-ink">
              Motivo de la modificación
            </label>
            <input
              id={reasonId}
              value={reason}
              maxLength={500}
              autoFocus
              aria-invalid={serverErrors.reason ? true : undefined}
              aria-describedby={serverErrors.reason ? `${reasonId}-error` : `${reasonId}-hint`}
              onChange={(e) => setReason(e.currentTarget.value)}
              className="h-11 w-full border border-rule-strong bg-panel px-2 text-sm text-ink aria-invalid:border-2 aria-invalid:border-alert"
            />
            {serverErrors.reason ? (
              <span id={`${reasonId}-error`} className="block font-semibold text-alert">
                {serverErrors.reason}
              </span>
            ) : (
              <span id={`${reasonId}-hint`} className="block">
                El estudiante verá el cambio, el motivo y quién lo hizo.
              </span>
            )}
            <span className="flex gap-3">
              <button
                type="button"
                disabled={fetcher.state !== "idle"}
                onClick={() => save(undefined, reason)}
                className="inline-flex h-11 cursor-pointer items-center border border-rule-strong rounded-md bg-accent px-3 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-wait disabled:opacity-70"
              >
                Guardar modificación
              </button>
              <button
                type="button"
                disabled={fetcher.state !== "idle"}
                onClick={cancelAmendment}
                className="inline-flex h-11 cursor-pointer items-center text-sm font-semibold text-ink underline"
              >
                Cancelar
              </button>
            </span>
          </div>
        )}
        {!amending && status}
        {serverErrors.row && <span className="block font-semibold text-alert">{serverErrors.row}</span>}
      </td>
    </tr>
  );
}

export default function Calificar({ loaderData }: Route.ComponentProps) {
  const { section, sheet, planComplete } = loaderData;
  const { activity } = sheet;
  const [message, setMessage] = useState("");
  // Rows with a save in flight, and rows with edits the server has not confirmed (failed, invalid or not yet sent).
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  // Live, so the count follows the teacher's edits without reloading the sheet.
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(
    () => new Set(sheet.rows.filter((r) => r.grade.state === "pending").map((r) => r.enrollmentId)),
  );
  // A closed section is read-only: every row behaves as published and nothing opens for amending.
  const published = activity.published || sheet.closed;
  const pending = pendingIds.size;
  const busyRows = saving.size + unsaved.size;
  const rubricTotal = activity.criteria.reduce((sum, c) => sum + c.weight, 0);

  // A repeated message must still be announced: toggle an invisible character.
  const announce = useCallback((text: string) => setMessage((prev) => (prev === text ? `${text}​` : text)), []);
  const onStatusChange = useCallback((id: string, status: RowStatus) => {
    setSaving((prev) => toggled(prev, id, status === "saving"));
    setUnsaved((prev) => toggled(prev, id, status === "unsaved"));
  }, []);
  const onPendingChange = useCallback((id: string, isPending: boolean) => setPendingIds((prev) => toggled(prev, id, isPending)), []);

  // Never lose a row: warn before closing the tab or leaving the page with unsaved rows.
  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (busyRows > 0) event.preventDefault();
      },
      [busyRows],
    ),
  );
  const blocker = useBlocker(({ currentLocation, nextLocation }) => busyRows > 0 && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("Hay filas sin guardar. ¿Salir de todos modos?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  return (
    <>
      <SectionShell name={loaderData.name} section={section} current="plan" nav={sheet.mayEditPlan}>
        <PageHeader title={`Calificar: ${activity.name}`}
          actions={
            sheet.mayEditPlan ? (
              <>
                <Link to={`/grupos/${section.id}/plan/actividades/${activity.id}`} className="text-sm font-semibold">
                  Rúbrica y enunciado
                </Link>
                <ExportButtons
                  what={`las notas de ${activity.name}`}
                  make={async () => {
                    const { book, section: info } = await fetchExport(section.id);
                    return activityDoc(book, info, activity.id);
                  }}
                />
              </>
            ) : undefined
          }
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
          <p>
            Tab avanza a la siguiente celda; Enter baja en la misma columna. Cada fila se guarda al salir de ella.
            {activity.requiresOnTime ? " Esta actividad exige entrega a tiempo: una entrega tarde vale 0." : ""}
          </p>
          <p className="font-semibold text-ink">
            {pending === 0 ? "Todos los estudiantes tienen nota." : pendingLine(pending, sheet.rows.length)}
          </p>
          {published && (
            <p className="font-semibold text-ink">
              Esta actividad ya está publicada.{pending > 0 ? " Aún puedes calificar a quienes siguen pendientes." : ""} Para
              cambiar una nota publicada, usa «Modificar» en su fila y escribe el motivo.
            </p>
          )}
        </PageHeader>

        {sheet.closed && (
          <div className="mt-6 max-w-3xl">
            <Notice tone="error">Este grupo está cerrado: sus notas son de solo lectura. Para cambiar algo, reábrelo desde la página del grupo.</Notice>
          </div>
        )}
        {sheet.mayPublish && !sheet.closed && activity.criteria.length > 0 && (
          <PublishBar
            sectionId={section.id}
            activity={activity}
            planComplete={planComplete}
            rubricComplete={rubricTotal === 10000}
            pending={pending}
            total={sheet.rows.length}
            saving={saving.size}
            unsavedNames={sheet.rows.filter((r) => unsaved.has(r.enrollmentId)).map((r) => r.name)}
            announce={announce}
          />
        )}

        {activity.byTeam && activity.criteria.length > 0 && !sheet.closed && (
          <TeamPanel teams={sheet.teams} rows={sheet.rows} criteria={activity.criteria} requiresOnTime={activity.requiresOnTime} published={activity.published} />
        )}

        {activity.criteria.length === 0 ? (
          <p className="mt-8 font-semibold text-alert">
            Esta actividad no tiene rúbrica. Agrega al menos un criterio en{" "}
            <Link to={`/grupos/${section.id}/plan/actividades/${activity.id}`} className="underline">
              la actividad
            </Link>
            .
          </p>
        ) : (
          <div className="relative mt-8 overflow-x-auto rounded-md border border-rule" role="region" aria-label={`Notas de ${activity.name}`} tabIndex={0}>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-rule-strong bg-panel text-left">
                  <th scope="col" className={`sticky left-0 z-10 bg-panel px-3 py-2 font-semibold ${STICKY_EDGE}`}>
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
                  {activity.inGroup && (
                    <th scope="col" className="px-2 py-2 font-semibold">
                      No cuenta
                      <span className="block text-xs font-normal text-ink-muted">fuera del promedio</span>
                    </th>
                  )}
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
                    inGroup={activity.inGroup}
                    published={published}
                    closed={sheet.closed}
                    announce={announce}
                    onStatusChange={onStatusChange}
                    onPendingChange={onPendingChange}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {message}
        </p>
      </SectionShell>
    </>
  );
}

/**
 * Publishing: a bar above the sheet and a confirmation dialog that states
 * the live Pending count. There is no unpublish.
 */
function PublishBar({
  sectionId,
  activity,
  planComplete,
  rubricComplete,
  pending,
  total,
  saving,
  unsavedNames,
  announce,
}: {
  sectionId: string;
  activity: Sheet["activity"];
  planComplete: boolean;
  rubricComplete: boolean;
  pending: number;
  total: number;
  saving: number;
  unsavedNames: string[];
  announce: (message: string) => void;
}) {
  const fetcher = useFetcher<PublishOutcome>({ key: `publish-${activity.id}` });
  const dialog = useRef<HTMLDialogElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [errorShown, setErrorShown] = useState(false);
  const busy = fetcher.state !== "idle";
  const outcome = fetcher.state === "idle" ? fetcher.data : undefined;

  useEffect(() => {
    if (!outcome) return;
    if (outcome.ok) {
      dialog.current?.close();
      announce(
        outcome.pending === 0
          ? `Publicaste ${activity.name}.`
          : `Publicaste ${activity.name}. ${outcome.pending} ${outcome.pending === 1 ? "estudiante sigue pendiente" : "estudiantes siguen pendientes"}.`,
      );
    } else {
      setErrorShown(true);
      announce(outcome.error);
    }
  }, [outcome, activity.name, announce]);

  // The dialog goes away with the reload that locks the sheet; keep focus on the result instead of losing it.
  const justPublished = activity.published && outcome?.ok === true;
  useEffect(() => {
    if (justPublished) notice.current?.focus();
  }, [justPublished]);

  if (activity.published) {
    return (
      <div ref={notice} tabIndex={-1} className="mt-6 max-w-3xl">
        <Notice>Publicada. Los estudiantes ya ven sus notas de {activity.name}.</Notice>
      </div>
    );
  }

  const blocker = !planComplete ? "plan" : !rubricComplete ? "rubric" : null;
  const waiting = saving > 0 || unsavedNames.length > 0;

  return (
    <section aria-labelledby="publicar" className="mt-6 max-w-3xl rounded-md border border-rule bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="space-y-1">
          <h2 id="publicar" className="font-semibold">
            Sin publicar
          </h2>
          <p className="text-sm text-ink-muted">Solo tú ves estas notas. Los estudiantes las ven cuando publiques.</p>
        </div>
        {blocker === null && (
          <PrimaryButton
            type="button"
            onClick={() => {
              setErrorShown(false);
              dialog.current?.showModal();
            }}
          >
            Publicar notas…
          </PrimaryButton>
        )}
      </div>
      {blocker !== null && (
        <p className="border-t border-rule px-4 py-3 text-sm font-semibold text-alert sm:px-5">
          {blocker === "plan" ? "Para publicar, el plan de evaluación debe sumar 100 %. " : "Para publicar, la rúbrica debe sumar 100 %. "}
          <Link
            to={blocker === "plan" ? `/grupos/${sectionId}/plan` : `/grupos/${sectionId}/plan/actividades/${activity.id}`}
            className="underline"
          >
            {blocker === "plan" ? "Ajustar los pesos del plan" : "Ajustar los criterios"}
          </Link>
        </p>
      )}

      {/* Publishing cannot be undone, so it gets a modal confirmation with protected focus. */}
      <dialog
        ref={dialog}
        aria-label={`Publicar ${activity.name}`}
        className="m-auto w-[min(34rem,calc(100%-2rem))] bg-transparent p-0 text-ink backdrop:bg-black/60"
      >
        <Panel title={activity.name}>
          <fetcher.Form method="post" className="space-y-4">
            <input type="hidden" name="intent" value="publish" />
            <p>Cada estudiante verá su nota, el detalle por criterio y tu observación. Nadie ve las notas de los demás.</p>
            <p>
              {pending === 0 ? (
                "Todos los estudiantes tienen nota."
              ) : (
                <>
                  <span className="font-semibold">
                    {pending} de {total}
                  </span>{" "}
                  {total === 1 ? "estudiante" : "estudiantes"} {pending === 1 ? "sigue pendiente y verá" : "siguen pendientes y verán"}{" "}
                  «Pendiente» hasta que {pending === 1 ? "le" : "les"} pongas nota. Puedes hacerlo también después de publicar.
                </>
              )}
            </p>
            <p className="border border-alert px-3 py-2 font-semibold">
              Publicar no se puede deshacer. Después, una nota publicada solo cambia con una modificación con motivo.
            </p>
            {saving > 0 && (
              <p className="text-sm font-semibold" role="status">
                Guardando {saving} {saving === 1 ? "fila" : "filas"}…
              </p>
            )}
            {unsavedNames.length > 0 && (
              <p className="text-sm font-semibold text-alert" role="status">
                Sin guardar: {unsavedNames.join(", ")}. Corrige las celdas marcadas o vuelve a la fila y sal de ella para
                guardarla.
              </p>
            )}
            {errorShown && outcome && !outcome.ok && (
              <p className="text-sm font-semibold text-alert" role="alert">
                {outcome.error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
              <SecondaryButton type="button" autoFocus onClick={() => dialog.current?.close()} className="h-12">
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={busy || waiting}>
                {busy ? "Publicando…" : "Sí, publicar"}
              </PrimaryButton>
            </div>
          </fetcher.Form>
        </Panel>
      </dialog>
    </section>
  );
}

function OverrideBadge({ enrollmentId, name, disabled }: { enrollmentId: string; name: string; disabled: boolean }) {
  const fetcher = useFetcher();
  return (
    <span className="mt-1 block text-xs font-semibold text-ink-muted">
      Ajuste individual
      {!disabled && (
        <fetcher.Form method="post" className="inline">
          <input type="hidden" name="intent" value="clear-override" />
          <input type="hidden" name="enrollmentId" value={enrollmentId} />
          <button type="submit" className="ml-1 cursor-pointer underline" aria-label={`Que ${name} vuelva a recibir la nota del equipo la próxima vez`}>
            · seguir la nota del equipo
          </button>
        </fetcher.Form>
      )}
    </span>
  );
}

/** Team activities: grade each team once; the grade is copied to every member without an Override. */
function TeamPanel({
  teams,
  rows,
  criteria,
  requiresOnTime,
  published,
}: {
  teams: Sheet["teams"];
  rows: Row[];
  criteria: Criterion[];
  requiresOnTime: boolean;
  published: boolean;
}) {
  return (
    <section aria-labelledby="equipos" className="mt-6 max-w-3xl space-y-3 rounded-md border border-rule bg-panel px-4 py-4 sm:px-5">
      <h2 id="equipos" className="font-semibold">
        Calificar por equipo
      </h2>
      <p className="text-sm text-ink-muted">
        La nota del equipo se copia a cada integrante al guardar; las casillas vacías no cambian lo que ya tengan. Quien tenga un
        ajuste individual conserva su nota; cambiar de equipo después no cambia notas ya puestas.
      </p>
      {teams.length === 0 && <p className="text-sm font-semibold text-alert">Este grupo aún no tiene equipos. Créalos en «Equipos».</p>}
      {teams.map((t) => (
        <TeamForm key={t.id} team={t} members={rows.filter((r) => t.memberIds.includes(r.enrollmentId))} criteria={criteria} requiresOnTime={requiresOnTime} published={published} />
      ))}
    </section>
  );
}

function TeamForm({
  team,
  members,
  criteria,
  requiresOnTime,
  published,
}: {
  team: Sheet["teams"][number];
  members: Row[];
  criteria: Criterion[];
  requiresOnTime: boolean;
  published: boolean;
}) {
  const fetcher = useFetcher<TeamOutcome>({ key: `team-${team.id}` });
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const failed = result && !result.ok ? result.errors : undefined;
  return (
    <fetcher.Form
      method="post"
      className="space-y-2 border-t border-rule pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const values = Object.fromEntries(criteria.map((c) => [c.id, String(data.get(`c:${c.id}`) ?? "")]));
        fetcher.submit(
          {
            intent: "team",
            teamId: team.id,
            values: JSON.stringify(values),
            late: String(data.get("late") === "on"),
            notSubmitted: String(data.get("notSubmitted") === "on"),
            feedback: String(data.get("feedback") ?? ""),
            ...(published ? { reason: String(data.get("reason") ?? "") } : {}),
          },
          { method: "post" },
        );
      }}
    >
      <p className="font-semibold">
        {team.name} <span className="text-sm font-normal text-ink-muted">· {members.map((m) => m.name).join(", ") || "sin integrantes"}</span>
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {criteria.map((c) => (
          <label key={c.id} className="space-y-1 text-sm font-semibold">
            <span className="block">{c.name}</span>
            <input name={`c:${c.id}`} inputMode="decimal" autoComplete="off" className="h-11 w-20 rounded-md border border-rule-strong bg-panel px-2 text-right text-ink" />
          </label>
        ))}
        {requiresOnTime && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="late" className="size-5 accent-[var(--ink)]" /> Tarde
          </label>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="notSubmitted" className="size-5 accent-[var(--ink)]" /> No entregó
        </label>
      </div>
      <label className="block space-y-1 text-sm font-semibold">
        <span className="block">Observación para el equipo</span>
        <input name="feedback" maxLength={2000} className="h-11 w-full rounded-md border border-rule-strong bg-panel px-2 text-ink" />
      </label>
      {published && (
        <label className="block space-y-1 text-sm font-semibold">
          <span className="block">Motivo de la modificación</span>
          <input name="reason" maxLength={500} className="h-11 w-full rounded-md border border-rule-strong bg-panel px-2 text-ink" />
        </label>
      )}
      <SecondaryButton type="submit" disabled={fetcher.state !== "idle" || members.length === 0}>
        {fetcher.state !== "idle" ? "Guardando…" : `Calificar ${team.name}`}
      </SecondaryButton>
      {failed && <p className="text-sm font-semibold text-alert">{Object.values(failed)[0]}</p>}
      {result?.ok && (
        <p className="text-sm" role="status">
          Guardado.{result.skipped.length > 0 ? ` Conservan su ajuste individual: ${result.skipped.join(", ")}.` : ""}
          {result.refused.length > 0 ? ` No se guardó para ${result.refused.join(", ")}: su nota cambió mientras tanto; recarga y revisa.` : ""}
        </p>
      )}
    </fetcher.Form>
  );
}
