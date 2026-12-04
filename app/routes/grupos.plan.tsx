import { env } from "cloudflare:workers";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { data, Form, Link, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.plan";
import { Field, Notice, PrimaryButton, SecondaryButton, useFocusFirstInvalid } from "~/components/form";
import { ReweightForm, weightsFrom } from "~/components/reweight-form";
import { PageHeader, SectionShell } from "~/components/section-shell";
import { getDb } from "~/db/client";
import { formatCalendarDate } from "~/lib/dates";
import { formatPercent, percentInput } from "~/lib/plan/weights";
import { Forbidden } from "~/services/forbidden";
import * as plan from "~/services/plan.server";
import { requireSignedIn } from "~/session.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const s = loaderData?.section;
  return [{ title: s ? `Plan de evaluación · ${s.subjectCode} Gr ${s.sectionNumber} · GradesManager` : "Plan de evaluación" }];
}

const NOT_FOUND = () => data("No encontramos la página que buscas.", { status: 404 });

async function context(request: Request, sectionId: string) {
  const { user, actor } = await requireSignedIn(request);
  const ctx: plan.PlanContext = {
    db: getDb(env.DB),
    actor,
    person: { email: user.email, emailVerified: true },
    sectionId,
  };
  return { user, ctx };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, ctx } = await context(request, params.sectionId);
  try {
    const current = await plan.getPlan(ctx);
    return { name: user.name || user.email, section: current.section, plan: current };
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
  const id = String(form.get("id") ?? "");
  const get = (name: string) => form.get(name) ?? "";
  try {
    const result = await (async () => {
      switch (intent) {
        case "add-period":
          return plan.addPeriod(ctx, { name: get("name") });
        case "update-period":
          return plan.updatePeriod(ctx, id, { name: get("name"), reportsOn: get("reportsOn") });
        case "delete-period":
          return plan.deletePeriod(ctx, id);
        case "add-category":
          return plan.addCategory(ctx, { periodId: String(get("periodId")), name: get("name"), weight: get("weight") });
        case "update-category":
          return plan.updateCategory(ctx, id, { periodId: String(get("periodId")), name: get("name"), weight: get("weight") });
        case "delete-category":
          return plan.deleteCategory(ctx, id);
        case "reweight-plan":
          return plan.reweightPlan(ctx, weightsFrom(form), get("reason"), user.id);
        case "add-standalone":
          return plan.addStandaloneActivity(ctx, { periodId: String(get("periodId")), name: get("name"), weight: get("weight") });
        case "add-activity":
          return plan.addActivity(ctx, { categoryId: String(get("categoryId")), name: get("name"), briefUrl: "" });
        default:
          return { ok: false as const, error: "Acción desconocida." };
      }
    })();
    return {
      key: String(form.get("key") ?? intent),
      ok: result.ok,
      error: result.ok ? undefined : result.error,
      field: result.ok ? undefined : (result as { field?: string }).field,
    };
  } catch (error) {
    if (error instanceof Forbidden) throw NOT_FOUND();
    throw error;
  }
}

type Plan = Awaited<ReturnType<typeof plan.getPlan>>;

/** A small button that opens one inline form. Both "+ Actividad" and "+ Grupo de actividades" use it, equally visible. */
function ToolButton({ open, onClick, plus = false, children, ...rest }: { open: boolean; onClick: () => void; plus?: boolean; children: ReactNode; "aria-label"?: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onClick}
      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-rule-strong bg-panel px-3 text-sm font-semibold text-ink hover:bg-subtle aria-expanded:bg-subtle"
      {...rest}
    >
      {plus && (
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 3v10M3 8h10" />
        </svg>
      )}
      {children}
    </button>
  );
}

/** Opens itself again when its own submit came back with an error, and closes when one of its keys succeeded. */
function useInlineToggle<T extends string>(result: ActionData | undefined, keys: Record<T, string>) {
  const failing = (Object.keys(keys) as T[]).find((k) => result?.key === keys[k] && !result.ok) ?? null;
  const [open, setOpen] = useState<T | null>(failing);
  useEffect(() => {
    if (!result) return;
    const mine = (Object.keys(keys) as T[]).find((k) => result.key === keys[k]);
    if (mine === undefined) return;
    setOpen(result.ok ? null : mine);
    // keys is rebuilt each render; its values are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);
  return [open, (k: T) => setOpen((o) => (o === k ? null : k))] as const;
}

/** A one-line form that adds one thing; its error shows under its field. */
function AddForm({
  formKey,
  intent,
  hidden,
  fields,
  submit,
  result,
  onCancel,
}: {
  formKey: string;
  intent: string;
  hidden?: Record<string, string>;
  fields: { name: string; label: string; placeholder?: string; inputMode?: "decimal"; className?: string }[];
  submit: string;
  result: ActionData | undefined;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const navigation = useNavigation();
  const busy = navigation.formData?.get("key") === formKey;
  const failed = result?.key === formKey && !result.ok ? result : undefined;
  const errorField = failed && fields.some((f) => f.name === failed.field) ? failed.field : undefined;
  useFocusFirstInvalid(ref, failed);
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
  }, []);
  return (
    <Form ref={ref} method="post" noValidate className="flex flex-col gap-3 rounded-md bg-subtle p-3 sm:flex-row sm:flex-wrap sm:items-start">
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="key" value={formKey} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((f) => (
        <Field
          key={f.name}
          id={`${formKey}-${f.name}`}
          label={f.label}
          name={f.name}
          placeholder={f.placeholder}
          inputMode={f.inputMode}
          className={f.className ?? "flex-1"}
          error={failed && f.name === errorField ? failed.error : undefined}
        />
      ))}
      <div className="flex gap-2 sm:mt-7">
        <PrimaryButton type="submit" disabled={busy} className="h-11">
          {busy ? "Agregando…" : submit}
        </PrimaryButton>
        <SecondaryButton type="button" onClick={onCancel}>
          Cancelar
        </SecondaryButton>
      </div>
      <div className="sm:basis-full">
        <Notice tone="error">{failed && errorField === undefined ? failed.error : undefined}</Notice>
      </div>
    </Form>
  );
}

export default function PlanDeEvaluacion({ loaderData, actionData }: Route.ComponentProps) {
  const { section, plan: p } = loaderData;
  const missing = 10000 - p.total;
  // Once anything is published, weight changes are Plan Changes with a reason (ReweightForm).
  const published = p.periods.some((period) => period.categories.some((c) => c.activities.some((a) => a.published)));
  const [adding, toggleAdding] = useInlineToggle(actionData, { period: "add-period" });
  const hasItems = p.periods.some((period) => period.categories.length > 0);
  return (
    <SectionShell name={loaderData.name} section={section} current="plan">
      <PageHeader
        title="Plan de evaluación"
        actions={
          <ToolButton open={adding === "period"} onClick={() => toggleAdding("period")} plus>
            Corte
          </ToolButton>
        }
      >
        <p className={p.complete ? "" : "font-semibold text-alert"} aria-live="polite">
          {p.complete
            ? "Los pesos suman 100 %."
            : missing > 0
              ? `Los pesos suman ${formatPercent(p.total)}: faltan ${formatPercent(missing)} para publicar notas.`
              : `Los pesos suman ${formatPercent(p.total)}: sobran ${formatPercent(-missing)}.`}
        </p>
      </PageHeader>

      {adding === "period" && (
        <div className="mt-4">
          <AddForm
            formKey="add-period"
            intent="add-period"
            fields={[{ name: "name", label: "Nombre del corte", placeholder: "Corte 4" }]}
            submit="Agregar corte"
            result={actionData}
            onCancel={() => toggleAdding("period")}
          />
        </div>
      )}

      <div className="mt-6 space-y-8">
        {p.periods.map((period) => (
          <PeriodBlock key={period.id} sectionId={section.id} period={period} periods={p.periods} result={actionData} />
        ))}
      </div>

      {hasItems && (
        <div className="mt-8">
          <ReweightForm
            formKey="reweight-plan"
            intent="reweight-plan"
            summary="Cambiar varios pesos a la vez"
            rows={p.periods.flatMap((period) => period.categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight })))}
            reasonRequired={published}
            result={actionData}
          />
        </div>
      )}
    </SectionShell>
  );
}

function PeriodBlock({
  sectionId,
  period,
  periods,
  result,
}: {
  sectionId: string;
  period: Plan["periods"][number];
  periods: Plan["periods"];
  result: ActionData | undefined;
}) {
  const editKey = `period-${period.id}`;
  const editRef = useRef<HTMLFormElement>(null);
  const editResult = result?.key === editKey ? result : undefined;
  useFocusFirstInvalid(editRef, editResult);
  const [open, toggle] = useInlineToggle(result, {
    activity: `add-standalone-${period.id}`,
    group: `add-category-${period.id}`,
    edit: editKey,
  });
  const headingId = `corte-${period.id}`;

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id={headingId} className="font-serif text-lg font-semibold">
            {period.name} <span className="font-normal text-ink-muted">· {formatPercent(period.weight)}</span>
          </h2>
          <span className="text-sm text-ink-muted">
            {period.reportsOn ? `Se reporta el ${formatCalendarDate(period.reportsOn)}` : "Sin fecha de reporte"}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <ToolButton open={open === "activity"} onClick={() => toggle("activity")} plus>
            Actividad
          </ToolButton>
          <ToolButton open={open === "group"} onClick={() => toggle("group")} plus>
            Grupo de actividades
          </ToolButton>
          <ToolButton open={open === "edit"} onClick={() => toggle("edit")} aria-label={`Editar ${period.name}`}>
            Editar
          </ToolButton>
        </div>
      </div>

      {open === "activity" && (
        <div className="mb-3">
          <AddForm
            formKey={`add-standalone-${period.id}`}
            intent="add-standalone"
            hidden={{ periodId: period.id }}
            fields={[
              { name: "name", label: "Nombre de la actividad", placeholder: "Parcial 1" },
              { name: "weight", label: "Peso (%)", placeholder: "10", inputMode: "decimal", className: "sm:w-44" },
            ]}
            submit="Agregar"
            result={result}
            onCancel={() => toggle("activity")}
          />
        </div>
      )}
      {open === "group" && (
        <div className="mb-3 space-y-2">
          <AddForm
            formKey={`add-category-${period.id}`}
            intent="add-category"
            hidden={{ periodId: period.id }}
            fields={[
              { name: "name", label: "Nombre del grupo", placeholder: "Talleres" },
              { name: "weight", label: "Peso (%)", placeholder: "20", inputMode: "decimal", className: "sm:w-44" },
            ]}
            submit="Agregar"
            result={result}
            onCancel={() => toggle("group")}
          />
          <p className="text-sm text-ink-muted">La nota del grupo es el promedio de sus actividades, como unos talleres.</p>
        </div>
      )}
      {open === "edit" && (
        <div className="mb-3 space-y-3 rounded-md bg-subtle p-3">
          <Form ref={editRef} method="post" noValidate className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-start">
            <input type="hidden" name="intent" value="update-period" />
            <input type="hidden" name="key" value={editKey} />
            <input type="hidden" name="id" value={period.id} />
            <Field
              id={`${editKey}-name`}
              label="Nombre"
              name="name"
              defaultValue={period.name}
              error={editResult && !editResult.ok && editResult.field === "name" ? editResult.error : undefined}
            />
            <Field
              id={`${editKey}-date`}
              label="Fecha de reporte"
              name="reportsOn"
              type="date"
              defaultValue={period.reportsOn ?? ""}
              error={editResult && !editResult.ok && editResult.field === "reportsOn" ? editResult.error : undefined}
            />
            <div className="flex gap-2 sm:mt-7">
              <PrimaryButton type="submit" className="h-11">
                Guardar
              </PrimaryButton>
              <SecondaryButton type="button" onClick={() => toggle("edit")}>
                Cancelar
              </SecondaryButton>
            </div>
          </Form>
          {period.categories.length === 0 && periods.length > 1 && (
            <Form method="post">
              <input type="hidden" name="intent" value="delete-period" />
              <input type="hidden" name="key" value={editKey} />
              <input type="hidden" name="id" value={period.id} />
              <button type="submit" className="cursor-pointer text-sm font-semibold text-alert underline">
                Borrar {period.name}
              </button>
            </Form>
          )}
          <Notice tone="error">{editResult && !editResult.ok && editResult.field === undefined ? editResult.error : undefined}</Notice>
        </div>
      )}

      {period.categories.length === 0 ? (
        <p className="rounded-md border border-dashed border-rule px-4 py-5 text-sm text-ink-muted">
          Sin actividades todavía. Agrega una actividad con su peso, o un grupo de actividades que se promedian.
        </p>
      ) : (
        <ul className="divide-y divide-rule rounded-md border border-rule">
          {period.categories.map((c) => (
            <CategoryRow key={c.id} sectionId={sectionId} category={c} periods={periods} result={result} />
          ))}
        </ul>
      )}
    </section>
  );
}

type Activity = Plan["periods"][number]["categories"][number]["activities"][number];

function rubricLine(a: Activity) {
  return a.criteria.length === 0
    ? "Sin rúbrica"
    : a.rubricComplete
      ? `Rúbrica de ${a.criteria.length} ${a.criteria.length === 1 ? "criterio" : "criterios"}`
      : `Rúbrica suma ${formatPercent(a.rubricTotal)}`;
}

/** One activity's line: name, rubric state, published, and Calificar. */
function ActivityLine({ sectionId, a, nested = false }: { sectionId: string; a: Activity; nested?: boolean }) {
  return (
    <>
      <Link to={`/grupos/${sectionId}/plan/actividades/${a.id}`} className={`order-1 min-w-0 sm:order-none sm:truncate ${nested ? "" : "font-semibold"}`}>
        {a.name}
      </Link>
      <span className={`order-3 col-span-2 text-sm sm:order-none sm:col-span-1 ${a.rubricComplete ? "text-ink-muted" : "font-semibold text-alert"}`}>
        {rubricLine(a)}
        {a.published ? " · publicada" : ""}
      </span>
      {a.criteria.length > 0 ? (
        <Link to={`/grupos/${sectionId}/calificar/${a.id}`} className={`text-sm font-semibold sm:order-none ${nested ? "order-2 text-right sm:text-left" : "order-4"}`} aria-label={`Calificar ${a.name}`}>
          Calificar
        </Link>
      ) : (
        <span className={nested ? "order-2 sm:order-none" : "order-4 sm:order-none"} />
      )}
    </>
  );
}

/** Name · state · Calificar · weight · actions, on one line from 640px. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_15rem_5rem_4rem_8.5rem]";

function CategoryRow({
  sectionId,
  category,
  periods,
  result,
}: {
  sectionId: string;
  category: Plan["periods"][number]["categories"][number];
  periods: Plan["periods"];
  result: ActionData | undefined;
}) {
  const editKey = `category-${category.id}`;
  const editRef = useRef<HTMLFormElement>(null);
  const editResult = result?.key === editKey ? result : undefined;
  useFocusFirstInvalid(editRef, editResult);
  const single = category.kind === "single";
  const [open, toggle] = useInlineToggle(result, { edit: editKey, activity: `add-activity-${category.id}` });
  const a = single ? category.activities[0] : undefined;

  const actions = (
    <span className={`flex justify-end gap-4 text-sm whitespace-nowrap sm:order-none sm:col-span-1 ${single ? "order-5" : "order-5 col-span-2"}`}>
      {!single && (
        <button type="button" aria-expanded={open === "activity"} onClick={() => toggle("activity")} className="cursor-pointer font-semibold text-accent">
          + Actividad
        </button>
      )}
      <button type="button" aria-expanded={open === "edit"} onClick={() => toggle("edit")} className="cursor-pointer font-semibold text-accent" aria-label={`Editar ${category.name}`}>
        Editar
      </button>
    </span>
  );

  return (
    <li>
      {single && a ? (
        <div className={`${ROW} px-4 py-3`}>
          <ActivityLine sectionId={sectionId} a={a} />
          <span className="order-2 text-right font-semibold sm:order-none">{formatPercent(category.weight)}</span>
          {actions}
        </div>
      ) : (
        <>
          <div className={`${ROW} px-4 py-3`}>
            <span className="order-1 min-w-0 font-semibold sm:order-none">{category.name}</span>
            <span className="order-3 col-span-2 text-sm text-ink-muted sm:order-none sm:col-span-1">
              Grupo · promedio de {category.activities.length} {category.activities.length === 1 ? "actividad" : "actividades"}
            </span>
            <span className="hidden sm:block" />
            <span className="order-2 text-right font-semibold sm:order-none">{formatPercent(category.weight)}</span>
            {actions}
          </div>
          {category.activities.length > 0 && (
            <ul className="pb-2">
              {category.activities.map((act) => (
                <li key={act.id} className={`${ROW} py-1.5 pr-4 pl-8`}>
                  <ActivityLine sectionId={sectionId} a={act} nested />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {open === "activity" && (
        <div className="px-4 pb-3">
          <AddForm
            formKey={`add-activity-${category.id}`}
            intent="add-activity"
            hidden={{ categoryId: category.id }}
            fields={[{ name: "name", label: `Nueva actividad en ${category.name}`, placeholder: "Taller 1" }]}
            submit="Agregar"
            result={result}
            onCancel={() => toggle("activity")}
          />
        </div>
      )}

      {open === "edit" && (
        <div className="space-y-3 px-4 pb-3">
          <Form ref={editRef} method="post" noValidate className="grid gap-3 rounded-md bg-subtle p-3 sm:grid-cols-[1fr_7rem_10rem_auto] sm:items-start">
            <input type="hidden" name="intent" value="update-category" />
            <input type="hidden" name="key" value={editKey} />
            <input type="hidden" name="id" value={category.id} />
            <Field
              id={`${editKey}-name`}
              label="Nombre"
              name="name"
              defaultValue={category.name}
              error={editResult && !editResult.ok && editResult.field === "name" ? editResult.error : undefined}
            />
            <Field
              id={`${editKey}-weight`}
              label="Peso (%)"
              name="weight"
              inputMode="decimal"
              defaultValue={percentInput(category.weight)}
              error={editResult && !editResult.ok && editResult.field === "weight" ? editResult.error : undefined}
            />
            <div className="space-y-1.5">
              <label htmlFor={`${editKey}-period`} className="block text-sm font-semibold">
                Corte
              </label>
              <select
                id={`${editKey}-period`}
                name="periodId"
                defaultValue={category.gradingPeriodId}
                aria-invalid={editResult && !editResult.ok && editResult.field === "periodId" ? true : undefined}
                aria-describedby={editResult && !editResult.ok && editResult.field === "periodId" ? `${editKey}-period-error` : undefined}
                className="h-12 w-full rounded-md border border-rule-strong bg-panel px-3 text-ink aria-invalid:border-alert"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {editResult && !editResult.ok && editResult.field === "periodId" && (
                <p id={`${editKey}-period-error`} className="text-sm font-semibold text-alert">
                  {editResult.error}
                </p>
              )}
            </div>
            <div className="flex gap-2 sm:mt-7">
              <PrimaryButton type="submit" className="h-11">
                Guardar
              </PrimaryButton>
              <SecondaryButton type="button" onClick={() => toggle("edit")}>
                Cancelar
              </SecondaryButton>
            </div>
          </Form>
          {/* A standalone activity is deleted from its own page; an empty group from here. */}
          {!single && category.activities.length === 0 && (
            <Form method="post">
              <input type="hidden" name="intent" value="delete-category" />
              <input type="hidden" name="key" value={editKey} />
              <input type="hidden" name="id" value={category.id} />
              <button type="submit" className="cursor-pointer text-sm font-semibold text-alert underline">
                Borrar {category.name}
              </button>
            </Form>
          )}
          <Notice tone="error">{editResult && !editResult.ok && editResult.field === undefined ? editResult.error : undefined}</Notice>
        </div>
      )}
    </li>
  );
}
