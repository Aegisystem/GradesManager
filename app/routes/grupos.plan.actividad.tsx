import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import type { Route } from "./+types/grupos.plan.actividad";
import { Field, Notice, PrimaryButton, SecondaryButton, useFocusFirstInvalid } from "~/components/form";
import { BackLink } from "~/components/back-link";
import { Placard } from "~/components/placard";
import { ReweightForm, weightsFrom } from "~/components/reweight-form";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getDb } from "~/db/client";
import { formatPercent, percentInput } from "~/lib/plan/weights";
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

function CriterionForm({
  formKey,
  intent,
  criterion,
  result,
  submit,
}: {
  formKey: string;
  intent: "add-criterion" | "update-criterion";
  criterion?: Criterion;
  result: ActionData | undefined;
  submit: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const navigation = useNavigation();
  const mine = result?.key === formKey ? result : undefined;
  useFocusFirstInvalid(ref, mine);
  const busy = navigation.formData?.get("key") === formKey;
  useEffect(() => {
    if (!criterion && mine?.ok) ref.current?.reset();
  }, [criterion, mine]);
  return (
    <Form
      ref={ref}
      method="post"
      noValidate
      className="grid gap-3 sm:grid-cols-[1fr_6rem_10rem_6rem] sm:items-start"
    >
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="key" value={formKey} />
      {criterion && <input type="hidden" name="id" value={criterion.id} />}
      <Field
        id={`${formKey}-name`}
        label="Criterio"
        name="name"
        defaultValue={criterion?.name}
        placeholder="Diagramas"
        error={mine && !mine.ok && mine.field === "name" ? mine.error : undefined}
      />
      <Field
        id={`${formKey}-weight`}
        label="Peso (%)"
        name="weight"
        inputMode="decimal"
        defaultValue={criterion ? percentInput(criterion.weight) : undefined}
        placeholder="50"
        error={mine && !mine.ok && mine.field === "weight" ? mine.error : undefined}
      />
      <div className="space-y-1.5">
        <label htmlFor={`${formKey}-kind`} className="block text-sm font-semibold">
          Se califica
        </label>
        <select
          id={`${formKey}-kind`}
          name="kind"
          defaultValue={criterion?.kind ?? "scale"}
          className="h-12 w-full border border-rule-strong bg-panel px-3 text-ink"
        >
          <option value="scale">de 0 a 5</option>
          <option value="points">por puntos</option>
        </select>
      </div>
      <Field
        id={`${formKey}-max`}
        label="Puntos (si aplica)"
        name="maxPoints"
        inputMode="decimal"
        defaultValue={points(criterion?.maxPoints ?? null)}
        placeholder="20"
        error={mine && !mine.ok && (mine.field === "maxPoints" || mine.field === "kind") ? mine.error : undefined}
      />
      <div className="space-y-2 sm:col-span-4">
        <SecondaryButton type="submit" disabled={busy}>
          {busy ? "Guardando…" : submit}
        </SecondaryButton>
        <Notice tone="error">{mine && !mine.ok && mine.field === undefined ? mine.error : undefined}</Notice>
      </div>
    </Form>
  );
}

export default function Actividad({ loaderData, actionData }: Route.ComponentProps) {
  const { section, activity, categories } = loaderData;
  const detailsRef = useRef<HTMLFormElement>(null);
  const detailsResult = actionData?.key === "activity" ? actionData : undefined;
  useFocusFirstInvalid(detailsRef, detailsResult);
  const navigation = useNavigation();
  const savingDetails = navigation.formData?.get("key") === "activity";
  const missing = 10000 - activity.rubricTotal;

  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <BackLink to={`/grupos/${section.id}/plan`}>Plan de evaluación</BackLink>
        <Placard
          tone="red"
          route={section.subjectCode}
          suffix={`GR ${section.sectionNumber}`}
          destination={activity.name}
          headingLevel={1}
          enter
        >
          {activity.briefUrl ? (
            <p>
              <a href={activity.briefUrl} target="_blank" rel="noreferrer noopener" className="font-semibold underline">
                Abrir el enunciado
              </a>
            </p>
          ) : (
            <p className="text-ink-muted">Esta actividad aún no tiene enlace al enunciado.</p>
          )}
          <p>
            {activity.criteria.length > 0 ? (
              <Link
                to={`/grupos/${section.id}/calificar/${activity.id}`}
                className="inline-flex min-h-11 items-center font-semibold underline"
              >
                Calificar esta actividad
              </Link>
            ) : (
              <span className="text-ink-muted">Para calificar, agrega al menos un criterio a la rúbrica.</span>
            )}
          </p>
        </Placard>

        <section className="mt-8 space-y-4" aria-labelledby="datos">
          <h2 id="datos" className="text-xl font-bold">
            Datos de la actividad
          </h2>
          <Form ref={detailsRef} method="post" noValidate className="space-y-4">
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
                className="h-12 w-full border border-rule-strong bg-panel px-3 text-ink aria-invalid:border-alert"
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

        <section className="mt-10 space-y-4" aria-labelledby="rubrica">
          <h2 id="rubrica" className="text-xl font-bold">
            Rúbrica
          </h2>
          <p className={`font-semibold ${activity.rubricComplete ? "" : "text-alert"}`} aria-live="polite">
            {activity.criteria.length === 0
              ? "Agrega al menos un criterio. Sus pesos deben sumar 100 %."
              : activity.rubricComplete
                ? "Los criterios suman 100 %."
                : missing > 0
                  ? `Los criterios suman ${formatPercent(activity.rubricTotal)}. Faltan ${formatPercent(missing)}.`
                  : `Los criterios suman ${formatPercent(activity.rubricTotal)}. Sobran ${formatPercent(-missing)}.`}
          </p>
          {activity.published && activity.criteria.length > 0 && (
            <>
              <p className="text-sm text-ink-muted">
                Esta actividad ya está publicada: sus criterios no cambian, pero sus pesos sí, con un motivo que tus
                estudiantes verán.
              </p>
              <ReweightForm
                formKey="reweight-rubric"
                intent="reweight-rubric"
                summary="Cambiar pesos de la rúbrica"
                rows={activity.criteria.map((c) => ({ id: c.id, name: c.name, weight: c.weight }))}
                reasonRequired
                result={actionData}
              />
            </>
          )}
          <ul className="space-y-4">
            {activity.criteria.map((c) => (
              <li key={c.id} className="space-y-3 border border-rule-strong bg-panel p-4">
                <p className="font-semibold">
                  {c.name} · {formatPercent(c.weight)} ·{" "}
                  {c.kind === "scale" ? "de 0 a 5" : `sobre ${points(c.maxPoints)} puntos`}
                </p>
                <details
                  open={
                    (actionData?.key === `criterion-${c.id}` || actionData?.key === `delete-criterion-${c.id}`) && !actionData.ok
                  }
                >
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">
                    Editar {c.name}
                  </summary>
                  <div className="mt-2">
                    <CriterionForm
                      formKey={`criterion-${c.id}`}
                      intent="update-criterion"
                      criterion={c}
                      result={actionData}
                      submit="Guardar criterio"
                    />
                  </div>
                  {/* Deleting is apart from saving, at the end of the edit area. */}
                  <Form method="post" className="mt-6 border-t border-rule pt-4">
                    <input type="hidden" name="intent" value="delete-criterion" />
                    <input type="hidden" name="key" value={`delete-criterion-${c.id}`} />
                    <input type="hidden" name="id" value={c.id} />
                    <SecondaryButton type="submit" className="border-alert text-alert">
                      Borrar el criterio {c.name}
                    </SecondaryButton>
                    <Notice tone="error">
                      {actionData?.key === `delete-criterion-${c.id}` && !actionData.ok ? actionData.error : undefined}
                    </Notice>
                  </Form>
                </details>
              </li>
            ))}
          </ul>
          <div className="space-y-2 border-t border-rule pt-4">
            <h3 className="font-bold">Agregar criterio</h3>
            <CriterionForm formKey="add-criterion" intent="add-criterion" result={actionData} submit="Agregar criterio" />
          </div>
        </section>

        {/* Deleting is irreversible: kept apart, at the end, with nothing next to it. */}
        <section className="mt-16 border-t border-rule-strong pt-6" aria-labelledby="borrar">
          <h2 id="borrar" className="text-lg font-bold">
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
      </main>
      <SiteFooter />
    </>
  );
}
