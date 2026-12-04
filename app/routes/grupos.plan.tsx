import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { data, Form, Link, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.plan";
import { Field, Notice, PrimaryButton, SecondaryButton, useFocusFirstInvalid } from "~/components/form";
import { BackLink } from "~/components/back-link";
import { Placard } from "~/components/placard";
import { ReweightForm, weightsFrom } from "~/components/reweight-form";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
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

/** A small form that adds one thing; its error shows under its field. */
function AddForm({
  formKey,
  intent,
  hidden,
  fields,
  submit,
  result,
}: {
  formKey: string;
  intent: string;
  hidden?: Record<string, string>;
  fields: { name: string; label: string; placeholder?: string; inputMode?: "decimal"; className?: string }[];
  submit: string;
  result: ActionData | undefined;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const navigation = useNavigation();
  const busy = navigation.formData?.get("key") === formKey;
  const failed = result?.key === formKey && !result.ok ? result : undefined;
  const errorField = failed && fields.some((f) => f.name === failed.field) ? failed.field : undefined;
  useFocusFirstInvalid(ref, failed);
  // Clear the inputs once this form's add succeeded.
  useEffect(() => {
    if (result?.key === formKey && result.ok) ref.current?.reset();
  }, [result, formKey]);
  return (
    <Form
      ref={ref}
      method="post"
      noValidate
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start"
    >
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
      <SecondaryButton type="submit" disabled={busy} className="sm:mt-7">
        {busy ? "Agregando…" : submit}
      </SecondaryButton>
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
  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}`}>{section.subjectCode} · Gr {section.sectionNumber}</BackLink>
        <Placard
          tone="red"
          route={section.subjectCode}
          suffix={`GR ${section.sectionNumber}`}
          destination="Plan de evaluación"
          headingLevel={1}
          enter
        >
          <p>
            Cada componente tiene un peso en la definitiva. Los pesos deben sumar 100 % antes de publicar
            notas.
          </p>
          <p className={`font-semibold ${p.complete ? "" : "text-alert"}`} aria-live="polite">
            {p.complete
              ? "Suma 100 %. El plan está completo."
              : missing > 0
                ? `Suma ${formatPercent(p.total)}. Faltan ${formatPercent(missing)} para llegar a 100 %.`
                : `Suma ${formatPercent(p.total)}. Sobran ${formatPercent(-missing)}.`}
          </p>
        </Placard>

        {p.periods.some((period) => period.categories.length > 0) && (
          <div className="mt-6">
            <ReweightForm
              formKey="reweight-plan"
              intent="reweight-plan"
              summary="Cambiar pesos del plan"
              rows={p.periods.flatMap((period) => period.categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight })))}
              reasonRequired={published}
              result={actionData}
            />
          </div>
        )}

        <div className="mt-8 space-y-10">
          {p.periods.map((period) => (
            <PeriodBlock key={period.id} sectionId={section.id} period={period} periods={p.periods} result={actionData} />
          ))}
        </div>

        <section className="mt-10 space-y-3 border-t border-rule-strong pt-6" aria-labelledby="nuevo-corte">
          <h2 id="nuevo-corte" className="text-xl font-bold">
            Agregar corte
          </h2>
          <AddForm
            formKey="add-period"
            intent="add-period"
            fields={[{ name: "name", label: "Nombre del corte", placeholder: "Corte 4" }]}
            submit="Agregar corte"
            result={actionData}
          />
        </section>
      </main>
      <SiteFooter />
    </>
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
  const headingId = `corte-${period.id}`;

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-strong pb-2">
        <h2 id={headingId} className="font-sign text-2xl">
          {period.name} · {formatPercent(period.weight)}
        </h2>
        <p className="text-sm text-ink-muted">
          {period.reportsOn ? `Se reporta el ${formatCalendarDate(period.reportsOn)}` : "Sin fecha de reporte"}
        </p>
      </div>

      <details open={editResult !== undefined && !editResult.ok}>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
          Editar o borrar {period.name}
        </summary>
        <Notice tone="error">{editResult && !editResult.ok && editResult.field === undefined ? editResult.error : undefined}</Notice>
        <div className="mt-2 space-y-3 border border-rule bg-panel p-4">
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
            <PrimaryButton type="submit" className="sm:mt-7">
              Guardar
            </PrimaryButton>
          </Form>
          {period.categories.length === 0 && periods.length > 1 && (
            <Form method="post" className="border-t border-rule pt-3">
              <input type="hidden" name="intent" value="delete-period" />
              <input type="hidden" name="key" value={editKey} />
              <input type="hidden" name="id" value={period.id} />
              <SecondaryButton type="submit">Borrar {period.name}</SecondaryButton>
            </Form>
          )}
        </div>
      </details>

      {period.categories.length === 0 ? (
        <p className="text-ink-muted">Este corte aún no tiene actividades.</p>
      ) : (
        <ul className="space-y-6">
          {period.categories.map((c) => (
            <CategoryBlock key={c.id} sectionId={sectionId} category={c} periods={periods} result={result} />
          ))}
        </ul>
      )}

      <div className="space-y-4 border-t border-rule pt-4">
        <AddForm
          formKey={`add-standalone-${period.id}`}
          intent="add-standalone"
          hidden={{ periodId: period.id }}
          fields={[
            { name: "name", label: `Nueva actividad en ${period.name}`, placeholder: "Parcial 1" },
            { name: "weight", label: "Peso (%)", placeholder: "10", inputMode: "decimal", className: "sm:w-28" },
          ]}
          submit="Agregar actividad"
          result={result}
        />
        <details open={result?.key === `add-category-${period.id}` && !result.ok}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
            Agregar un grupo de actividades (por ejemplo, talleres que se promedian)
          </summary>
          <div className="mt-2">
            <AddForm
              formKey={`add-category-${period.id}`}
              intent="add-category"
              hidden={{ periodId: period.id }}
              fields={[
                { name: "name", label: "Nombre del grupo", placeholder: "Talleres" },
                { name: "weight", label: "Peso (%)", placeholder: "20", inputMode: "decimal", className: "sm:w-28" },
              ]}
              submit="Agregar grupo"
              result={result}
            />
          </div>
        </details>
      </div>
    </section>
  );
}

function CategoryBlock({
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

  if (category.kind === "single") {
    // A standalone activity: one row with its weight, straight to the activity.
    const a = category.activities[0];
    return (
      <li className="border border-rule-strong">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-panel px-4 py-2">
          <h3 className="text-lg font-bold">
            {a ? (
              <Link to={`/grupos/${sectionId}/plan/actividades/${a.id}`} className="inline-flex min-h-11 items-center underline">
                {category.name}
              </Link>
            ) : (
              category.name
            )}
          </h3>
          <p className="flex items-center gap-4">
            {a && a.criteria.length > 0 && (
              <Link to={`/grupos/${sectionId}/calificar/${a.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold underline" aria-label={`Calificar ${a.name}`}>
                Calificar
              </Link>
            )}
            <span className="font-semibold">{formatPercent(category.weight)}</span>
          </p>
        </div>
        {a && (
          <p className={`border-t border-rule px-4 py-2 text-sm ${a.rubricComplete ? "text-ink-muted" : "font-semibold text-alert"}`}>
            Actividad ·{" "}
            {a.criteria.length === 0
              ? "sin rúbrica"
              : a.rubricComplete
                ? `rúbrica de ${a.criteria.length} ${a.criteria.length === 1 ? "criterio" : "criterios"}`
                : `rúbrica suma ${formatPercent(a.rubricTotal)}`}
            {a.published ? " · publicada" : ""}
          </p>
        )}
        <details open={editResult !== undefined && !editResult.ok} className="border-t border-rule px-4 py-1">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
            Cambiar peso o corte de {category.name}
          </summary>
          <Form ref={editRef} method="post" noValidate className="grid gap-3 py-3 sm:grid-cols-[7rem_10rem_auto] sm:items-start">
            <input type="hidden" name="intent" value="update-category" />
            <input type="hidden" name="key" value={editKey} />
            <input type="hidden" name="id" value={category.id} />
            <input type="hidden" name="name" value={category.name} />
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
                className="h-12 w-full border border-rule-strong bg-panel px-3 text-ink"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <PrimaryButton type="submit" className="sm:mt-7">
              Guardar
            </PrimaryButton>
          </Form>
          <Notice tone="error">{editResult && !editResult.ok && editResult.field !== "weight" ? editResult.error : undefined}</Notice>
        </details>
      </li>
    );
  }

  return (
    <li className="border border-rule-strong">
      <div className="flex flex-wrap items-baseline justify-between gap-2 bg-panel px-4 py-3">
        <h3 className="text-lg font-bold">{category.name}</h3>
        <p className="font-semibold">
          <span className="mr-2 text-sm font-normal text-ink-muted">Grupo · promedio de {category.activities.length}</span>
          {formatPercent(category.weight)}
        </p>
      </div>
      <div className="space-y-3 border-t border-rule px-4 py-3">
        {category.activities.length === 0 ? (
          <p className="text-sm text-ink-muted">Sin actividades.</p>
        ) : (
          <ul className="divide-y divide-rule">
            {category.activities.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link
                  to={`/grupos/${sectionId}/plan/actividades/${a.id}`}
                  className="inline-flex min-h-11 items-center font-semibold underline"
                >
                  {a.name}
                </Link>
                {a.criteria.length > 0 && (
                  <Link
                    to={`/grupos/${sectionId}/calificar/${a.id}`}
                    className="inline-flex min-h-11 items-center text-sm font-semibold underline"
                    aria-label={`Calificar ${a.name}`}
                  >
                    Calificar
                  </Link>
                )}
                <span className={`text-sm ${a.rubricComplete ? "text-ink-muted" : "font-semibold text-alert"}`}>
                  {a.criteria.length === 0
                    ? "Sin rúbrica"
                    : a.rubricComplete
                      ? `Rúbrica de ${a.criteria.length} ${a.criteria.length === 1 ? "criterio" : "criterios"}`
                      : `Rúbrica suma ${formatPercent(a.rubricTotal)}`}
                  {a.requiresOnTime ? " · exige entrega a tiempo" : ""}
                  {a.published ? " · publicada" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        <AddForm
          formKey={`add-activity-${category.id}`}
          intent="add-activity"
          hidden={{ categoryId: category.id }}
          fields={[{ name: "name", label: `Nueva actividad en ${category.name}`, placeholder: "Taller 1" }]}
          submit="Agregar actividad"
          result={result}
        />
        <details open={editResult !== undefined && !editResult.ok}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
            Editar o borrar {category.name}
          </summary>
          <div className="mt-2 space-y-3">
            <Form ref={editRef} method="post" noValidate className="grid gap-3 sm:grid-cols-[1fr_7rem_10rem_auto] sm:items-start">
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
                  className="h-12 w-full border border-rule-strong bg-panel px-3 text-ink aria-invalid:border-alert"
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
              <PrimaryButton type="submit" className="sm:mt-7">
                Guardar
              </PrimaryButton>
            </Form>
            {category.activities.length === 0 && (
              <Form method="post">
                <input type="hidden" name="intent" value="delete-category" />
                <input type="hidden" name="key" value={editKey} />
                <input type="hidden" name="id" value={category.id} />
                <SecondaryButton type="submit">Borrar {category.name}</SecondaryButton>
              </Form>
            )}
          </div>
        </details>
        <Notice tone="error">{editResult && !editResult.ok && editResult.field === undefined ? editResult.error : undefined}</Notice>
      </div>
    </li>
  );
}
