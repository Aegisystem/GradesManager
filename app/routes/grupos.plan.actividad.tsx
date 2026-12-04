import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.plan.actividad";
import { Field, Notice, PrimaryButton, SecondaryButton, useFocusFirstInvalid } from "~/components/form";
import { ReweightForm, weightsFrom } from "~/components/reweight-form";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { formatPercent, percentInput, splitEvenly } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import * as plan from "~/services/plan.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `${loaderData.activity.name} · Plan de evaluación` : "Actividad" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  const ctx: plan.PlanContext = { db: getDb(env.DB), actor, person: { email: user.email, emailVerified: true }, sectionId };
  return { user, ctx };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    const current = await plan.getPlan(ctx);
    // Only groups take more activities; a standalone activity stays in its own plan item.
    const categories = current.periods.flatMap((p) =>
      p.categories.map((c) => ({ id: c.id, label: `${c.name} · ${p.name}`, kind: c.kind })),
    );
    const activity = current.periods
      .flatMap((p) => p.categories)
      .flatMap((c) => c.activities)
      .find((a) => a.id === params.activityId);
    if (!activity) throw NOT_FOUND();
    return { name: user.name || user.email, section: current.section, activity, categories };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

type ActionData = { key: string; ok: boolean; error?: string; field?: string };

export async function action({ request, params }: Route.ActionArgs): Promise<ActionData> {
  const { user, ctx } = await context(request, params.sectionId);
  const form = await request.formData();
  const intent = String(form.get("intent"));
  const key = String(form.get("key") ?? intent);
  const id = String(form.get("id") ?? "");
  const criterionInput = () => ({
    name: form.get("name") ?? "",
    weight: form.get("weight") ?? "",
    kind: form.get("kind") ?? "",
    maxPoints: form.get("maxPoints") ?? "",
  });
  try {
    if (intent === "delete-activity") {
      const result = await plan.deleteActivity(ctx, params.activityId);
      if (result.ok) throw redirect(`/grupos/${params.sectionId}/plan`);
      return { key, ok: false, error: result.error };
    }
    const result =
      intent === "update-activity"
        ? await plan.updateActivity(ctx, params.activityId, {
            categoryId: String(form.get("categoryId") ?? ""),
            name: form.get("name") ?? "",
            briefUrl: form.get("briefUrl") ?? "",
            requiresOnTime: form.get("requiresOnTime") === "on",
            byTeam: form.get("byTeam") === "on",
          })
        : intent === "add-criterion"
          ? await plan.addCriterion(ctx, params.activityId, criterionInput())
          : intent === "update-criterion"
            ? await plan.updateCriterion(ctx, id, criterionInput(), params.activityId)
            : intent === "delete-criterion"
              ? await plan.deleteCriterion(ctx, id, params.activityId)
              : intent === "reweight-rubric"
                ? await plan.reweightRubric(ctx, params.activityId, weightsFrom(form), form.get("reason") ?? "", user.id)
                : { ok: false as const, error: "Acción desconocida." };
    return { key, ok: result.ok, error: result.ok ? undefined : result.error, field: result.ok ? undefined : (result as { field?: string }).field };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

type Criterion = Awaited<ReturnType<typeof loader>>["activity"]["criteria"][number];

function points(hundredths: number | null) {
  if (hundredths === null) return "";
  return (hundredths / 100).toString().replace(".", ",");
}

const scaleOf = (c: Criterion) => (c.kind === "scale" ? "De 0 a 5" : `Sobre ${points(c.maxPoints)} puntos`);

/**
 * The rubric's 100 % at a glance: one navy segment per criterion, in order,
 * and what is still missing as an empty stretch. Over 100 %, everything turns alert.
 * The rows below say the same in text, so this stays out of the accessibility tree.
 */
function WeightBar({ criteria, total }: { criteria: Criterion[]; total: number }) {
  const scale = Math.max(total, 10000);
  const over = total > 10000;
  return (
    <div aria-hidden="true" className="flex h-9 w-full gap-0.5 overflow-hidden rounded-md border border-rule bg-subtle">
      {criteria.map((c) => (
        <div
          key={c.id}
          style={{ width: `${(c.weight / scale) * 100}%` }}
          title={`${c.name} · ${formatPercent(c.weight)}`}
          className={`flex min-w-0 items-center px-2.5 text-xs font-semibold ${over ? "bg-alert text-white" : "bg-accent text-on-accent"}`}
        >
          {/* Names fit in wide segments; a narrow one keeps only its weight, or nothing. */}
          <span className="truncate">
            {c.weight >= 1800 ? `${c.name} · ` : ""}
            {c.weight >= 700 ? formatPercent(c.weight) : ""}
          </span>
        </div>
      ))}
      {total < 10000 && (
        <div className="flex min-w-0 flex-1 items-center justify-center px-2 text-xs font-semibold text-ink-muted">
          <span className="truncate">{criteria.length === 0 ? "100 % por repartir" : `Faltan ${formatPercent(10000 - total)}`}</span>
        </div>
      )}
    </div>
  );
}

/** «De 0 a 5» or «Por puntos», as a two-way switch; points ask for their maximum beside it. */
function ScaleSwitch({ id, criterion, error }: { id: string; criterion?: Criterion; error?: string }) {
  const [kind, setKind] = useState<"scale" | "points">(criterion?.kind ?? "scale");
  const option = (value: "scale" | "points", label: string) => (
    <label className="flex cursor-pointer items-center rounded px-3 text-sm font-semibold whitespace-nowrap text-ink-muted has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
      <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />
      {label}
    </label>
  );
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="mb-1.5 text-sm font-semibold">Se califica</legend>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="inline-flex h-12 rounded-md border border-rule-strong bg-panel p-1">
          {option("scale", "De 0 a 5")}
          {option("points", "Por puntos")}
        </div>
        {kind === "points" && (
          <label className="flex items-center gap-2 text-sm">
            sobre
            <input
              id={`${id}-max`}
              name="maxPoints"
              inputMode="decimal"
              defaultValue={points(criterion?.maxPoints ?? null)}
              aria-label="Puntos máximos"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-max-error` : undefined}
              className="h-12 w-20 rounded-md border border-rule-strong bg-panel px-3 text-base text-ink placeholder:text-ink-muted aria-invalid:border-alert"
            />
            puntos
          </label>
        )}
      </div>
      {error && (
        <p id={`${id}-max-error`} className="text-sm font-semibold text-alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Adds a criterion, or edits one in place. Its errors show under their field. */
function CriterionForm({
  formKey,
  criterion,
  defaultWeight,
  result,
  onCancel,
}: {
  formKey: string;
  criterion?: Criterion;
  /** For a new criterion: what is still missing to reach 100 %. */
  defaultWeight?: number;
  result: ActionData | undefined;
  onCancel?: () => void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const navigation = useNavigation();
  const mine = result?.key === formKey ? result : undefined;
  const failed = mine && !mine.ok ? mine : undefined;
  useFocusFirstInvalid(ref, failed);
  const busy = navigation.formData?.get("key") === formKey;
  // After adding one, the next criterion starts right away.
  useEffect(() => {
    if (!criterion && mine?.ok) ref.current?.querySelector<HTMLInputElement>("input[name=name]")?.focus();
  }, [criterion, mine]);
  const fieldError = (...fields: string[]) => (failed?.field && fields.includes(failed.field) ? failed.error : undefined);
  return (
    <Form ref={ref} method="post" noValidate className="grid gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_7.5rem] lg:grid-cols-[minmax(0,1fr)_auto_7.5rem]">
      <input type="hidden" name="intent" value={criterion ? "update-criterion" : "add-criterion"} />
      <input type="hidden" name="key" value={formKey} />
      {criterion && <input type="hidden" name="id" value={criterion.id} />}
      <Field
        id={`${formKey}-name`}
        label="Criterio"
        name="name"
        defaultValue={criterion?.name}
        placeholder="Por ejemplo, Diagramas"
        autoComplete="off"
        className="order-1"
        error={fieldError("name")}
      />
      <Field
        id={`${formKey}-weight`}
        label="Peso (%)"
        name="weight"
        inputMode="decimal"
        defaultValue={criterion ? percentInput(criterion.weight) : defaultWeight ? percentInput(defaultWeight) : undefined}
        className="order-2 lg:order-3"
        error={fieldError("weight")}
      />
      <div className="order-3 sm:col-span-2 lg:order-2 lg:col-span-1">
        <ScaleSwitch id={formKey} criterion={criterion} error={fieldError("maxPoints", "kind")} />
      </div>
      <div className="order-4 flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
        <PrimaryButton type="submit" disabled={busy} className="h-11">
          {busy ? "Guardando…" : criterion ? "Guardar" : "Agregar criterio"}
        </PrimaryButton>
        {onCancel && (
          <SecondaryButton type="button" onClick={onCancel}>
            Cancelar
          </SecondaryButton>
        )}
      </div>
      <div className="order-5 sm:col-span-2 lg:col-span-3 empty:hidden">
        <Notice tone="error">{failed && !failed.field ? failed.error : undefined}</Notice>
      </div>
    </Form>
  );
}

/** Name · how it is graded · weight · Editar, on one line from 640px. */
const COLUMNS = "gap-x-4 px-4 sm:grid-cols-[minmax(0,1fr)_11rem_5.5rem_4.5rem]";
const ROW = `grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-y-1 py-3 ${COLUMNS}`;

function CriterionRow({ criterion: c, editable, result }: { criterion: Criterion; editable: boolean; result: ActionData | undefined }) {
  const editKey = `criterion-${c.id}`;
  const deleteKey = `delete-criterion-${c.id}`;
  const failing = (result?.key === editKey || result?.key === deleteKey) && !result.ok;
  const [open, setOpen] = useState(failing);
  useEffect(() => {
    if (result?.key === editKey || result?.key === deleteKey) setOpen(!result.ok);
  }, [result, editKey, deleteKey]);
  const deleting = useNavigation().formData?.get("key") === deleteKey;
  return (
    <li>
      <div className={ROW}>
        <span className="order-1 min-w-0 font-semibold sm:order-none">{c.name}</span>
        <span className="order-3 text-sm text-ink-muted sm:order-none">{scaleOf(c)}</span>
        <span className="order-2 text-right font-semibold tabular-nums sm:order-none">{formatPercent(c.weight)}</span>
        {editable ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            aria-label={`Editar ${c.name}`}
            className="order-4 cursor-pointer text-right text-sm font-semibold text-accent sm:order-none"
          >
            {open ? "Cerrar" : "Editar"}
          </button>
        ) : (
          <span className="hidden sm:block" />
        )}
      </div>
      {editable && open && (
        <div className="mx-4 mb-4 space-y-4 rounded-md bg-subtle p-4">
          <CriterionForm formKey={editKey} criterion={c} result={result} onCancel={() => setOpen(false)} />
          {/* Deleting is apart from saving, below it. */}
          <Form method="post" className="border-t border-rule pt-3">
            <input type="hidden" name="intent" value="delete-criterion" />
            <input type="hidden" name="key" value={deleteKey} />
            <input type="hidden" name="id" value={c.id} />
            <button type="submit" disabled={deleting} className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-alert underline disabled:cursor-wait">
              {deleting ? "Borrando…" : `Borrar el criterio ${c.name}`}
            </button>
            <Notice tone="error">{result?.key === deleteKey && !result.ok ? result.error : undefined}</Notice>
          </Form>
        </div>
      )}
    </li>
  );
}

export default function Actividad({ loaderData, actionData }: Route.ComponentProps) {
  const { section, activity, categories } = loaderData;
  const detailsRef = useRef<HTMLFormElement>(null);
  const detailsResult = actionData?.key === "activity" ? actionData : undefined;
  useFocusFirstInvalid(detailsRef, detailsResult);
  const navigation = useNavigation();
  const savingDetails = navigation.formData?.get("key") === "activity";
  const busyKey = navigation.formData?.get("key");
  const criteria = activity.criteria;
  const total = activity.rubricTotal;
  const missing = 10000 - total;
  // Once published, criteria are fixed; only their weights change, with a reason (ReweightForm).
  const editable = !activity.published;
  const even = criteria.length >= 2 ? splitEvenly(criteria.length) : [];

  return (
    <>
      <SectionShell name={loaderData.name} section={section} current="plan">
        <PageHeader
          title={activity.name}
          actions={
            <>
              {activity.briefUrl && (
                <a href={activity.briefUrl} target="_blank" rel="noreferrer noopener" className="inline-flex h-10 items-center rounded-md px-4 text-sm font-semibold no-underline border border-rule-strong text-ink hover:bg-subtle">
                  Abrir el enunciado
                </a>
              )}
              {criteria.length > 0 && (
                <Link to={`/grupos/${section.id}/calificar/${activity.id}`} className="inline-flex h-10 items-center rounded-md px-4 text-sm font-semibold no-underline bg-accent text-on-accent hover:bg-accent-hover">
                  Calificar
                </Link>
              )}
            </>
          }
        >
          {!activity.briefUrl && <p>Sin enlace al enunciado.</p>}
        </PageHeader>

        <section className="mt-6 space-y-4" aria-labelledby="rubrica">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="rubrica" className="font-serif text-xl font-semibold">
              Rúbrica
            </h2>
            <p className={`text-sm font-semibold ${activity.rubricComplete ? "text-ink-muted" : "text-alert"}`} aria-live="polite">
              {criteria.length === 0
                ? "Sin criterios todavía"
                : activity.rubricComplete
                  ? `${criteria.length} ${criteria.length === 1 ? "criterio" : "criterios"} · suman 100 %`
                  : missing > 0
                    ? `Suman ${formatPercent(total)} · faltan ${formatPercent(missing)}`
                    : `Suman ${formatPercent(total)} · sobran ${formatPercent(-missing)}`}
            </p>
          </div>
          <p className="text-sm text-ink-muted">Lo que vas a calificar en esta actividad. Cada criterio pesa una parte de la nota; entre todos suman 100 %.</p>

          <WeightBar criteria={criteria} total={total} />

          {editable && !activity.rubricComplete && criteria.length >= 2 && (
            <Form method="post" className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <input type="hidden" name="intent" value="reweight-rubric" />
              <input type="hidden" name="key" value="reweight-even" />
              {criteria.map((c, i) => (
                <input key={c.id} type="hidden" name={`w:${c.id}`} value={percentInput(even[i])} />
              ))}
              <SecondaryButton type="submit" disabled={busyKey === "reweight-even"}>
                {busyKey === "reweight-even" ? "Repartiendo…" : "Repartir el 100 % por igual"}
              </SecondaryButton>
              <span className="text-sm text-ink-muted">
                {criteria.length} criterios de {formatPercent(even[even.length - 1])}
                {even[0] !== even[even.length - 1] ? ` (el primero, ${formatPercent(even[0])})` : ""}.
              </span>
              <div className="basis-full empty:hidden">
                <Notice tone="error">{actionData?.key === "reweight-even" && !actionData.ok ? actionData.error : undefined}</Notice>
              </div>
            </Form>
          )}

          <div className="overflow-hidden rounded-md border border-rule bg-panel">
            {criteria.length > 0 && (
              <>
                <div className={`hidden border-b border-rule bg-subtle py-2 text-xs font-semibold text-ink-muted sm:grid ${COLUMNS}`} aria-hidden="true">
                  <span>Criterio</span>
                  <span>Se califica</span>
                  <span className="text-right">Peso</span>
                  <span />
                </div>
                <ul className="divide-y divide-rule">
                  {criteria.map((c) => (
                    <CriterionRow key={c.id} criterion={c} editable={editable} result={actionData} />
                  ))}
                </ul>
              </>
            )}

            {editable && (
              <div className={`space-y-4 bg-subtle p-4 ${criteria.length > 0 ? "border-t border-rule" : ""}`}>
                {criteria.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                    <p className="max-w-prose">
                      Agrega cada cosa que vas a calificar, por ejemplo «Diagramas» y «Pruebas». ¿Solo una nota? Usa un único criterio.
                    </p>
                    <Form method="post">
                      <input type="hidden" name="intent" value="add-criterion" />
                      <input type="hidden" name="key" value="single-criterion" />
                      <input type="hidden" name="name" value="Nota" />
                      <input type="hidden" name="weight" value="100" />
                      <input type="hidden" name="kind" value="scale" />
                      <SecondaryButton type="submit" disabled={busyKey === "single-criterion"}>
                        {busyKey === "single-criterion" ? "Creando…" : "Una sola nota de 0 a 5"}
                      </SecondaryButton>
                    </Form>
                  </div>
                ) : (
                  <h3 className="font-semibold">Agregar criterio</h3>
                )}
                {/* Remounts after each change, so the weight starts at what is still missing. */}
                <CriterionForm key={`${criteria.length}-${total}`} formKey="add-criterion" defaultWeight={missing > 0 ? missing : undefined} result={actionData} />
              </div>
            )}
          </div>

          {activity.published && criteria.length > 0 && (
            <>
              <p className="text-sm text-ink-muted">
                Esta actividad ya está publicada: sus criterios no cambian, pero sus pesos sí, con un motivo que tus estudiantes verán.
              </p>
              <ReweightForm
                formKey="reweight-rubric"
                intent="reweight-rubric"
                summary="Cambiar pesos de la rúbrica"
                rows={criteria.map((c) => ({ id: c.id, name: c.name, weight: c.weight }))}
                reasonRequired
                result={actionData}
              />
            </>
          )}
        </section>

        <section className="mt-12 space-y-4 border-t border-rule pt-6" aria-labelledby="datos">
          <h2 id="datos" className="font-serif text-xl font-semibold">
            Datos de la actividad
          </h2>
          <Form ref={detailsRef} method="post" noValidate className="max-w-2xl space-y-4">
            <input type="hidden" name="intent" value="update-activity" />
            <input type="hidden" name="key" value="activity" />
            <Field
              id="activity-name"
              label="Nombre"
              name="name"
              defaultValue={activity.name}
              error={detailsResult && !detailsResult.ok && detailsResult.field === "name" ? detailsResult.error : undefined}
            />
            <Field
              id="activity-brief"
              label="Enlace al enunciado"
              name="briefUrl"
              type="url"
              inputMode="url"
              defaultValue={activity.briefUrl ?? ""}
              placeholder="https://drive.google.com/…"
              hint="Un enlace de Drive, del LMS o de cualquier página. Se abre en otra pestaña."
              error={detailsResult && !detailsResult.ok && detailsResult.field === "briefUrl" ? detailsResult.error : undefined}
            />
            {categories.find((c) => c.id === activity.categoryId)?.kind === "single" ? (
              <>
                {/* A standalone activity keeps its own item in the plan; its weight is edited there. */}
                <input type="hidden" name="categoryId" value={activity.categoryId} />
                <p className="text-sm text-ink-muted">
                  Actividad con su propio peso en el plan. El peso y el corte se cambian en el plan de evaluación.
                </p>
              </>
            ) : (
            <div className="space-y-1.5">
              <label htmlFor="activity-category" className="block text-sm font-semibold">
                Grupo de actividades
              </label>
              <select
                id="activity-category"
                name="categoryId"
                defaultValue={activity.categoryId}
                aria-invalid={detailsResult && !detailsResult.ok && detailsResult.field === "categoryId" ? true : undefined}
                aria-describedby={detailsResult && !detailsResult.ok && detailsResult.field === "categoryId" ? "activity-category-error" : undefined}
                className="h-12 w-full rounded-md border border-rule-strong bg-panel px-3 text-ink aria-invalid:border-alert"
              >
                {categories.filter((c) => c.kind === "group").map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              {detailsResult && !detailsResult.ok && detailsResult.field === "categoryId" && (
                <p id="activity-category-error" className="text-sm font-semibold text-alert">
                  {detailsResult.error}
                </p>
              )}
            </div>
            )}
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                name="requiresOnTime"
                defaultChecked={activity.requiresOnTime}
                className="size-5 accent-[var(--ink)]"
              />
              <span>Exige entrega a tiempo (una entrega tarde vale 0)</span>
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="byTeam" defaultChecked={activity.byTeam} className="size-5 accent-[var(--ink)]" />
              <span>Se califica por equipos (la nota del equipo se copia a cada integrante)</span>
            </label>
            {detailsResult && !detailsResult.ok && (detailsResult.field === "requiresOnTime" || detailsResult.field === "byTeam" || detailsResult.field === undefined) && (
              <p role="alert" className="text-sm font-semibold text-alert">
                {detailsResult.error}
              </p>
            )}
            <PrimaryButton type="submit" disabled={savingDetails}>
              {savingDetails ? "Guardando…" : "Guardar datos"}
            </PrimaryButton>
            <Notice>{detailsResult?.ok ? "Datos guardados." : undefined}</Notice>
          </Form>
        </section>

        {/* Deleting is irreversible: kept apart, at the end, with nothing next to it. */}
        <section className="mt-12 border-t border-rule pt-6" aria-labelledby="borrar">
          <h2 id="borrar" className="font-serif text-lg font-semibold">
            Borrar esta actividad
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Se borra con su rúbrica. No se puede borrar una actividad ya publicada.</p>
          <Form method="post" className="mt-3">
            <input type="hidden" name="intent" value="delete-activity" />
            <input type="hidden" name="key" value="delete-activity" />
            <SecondaryButton type="submit" className="border-alert text-alert">
              Borrar {activity.name}
            </SecondaryButton>
          </Form>
          <Notice tone="error">{actionData?.key === "delete-activity" && !actionData.ok ? actionData.error : undefined}</Notice>
        </section>
      </SectionShell>
    </>
  );
}
