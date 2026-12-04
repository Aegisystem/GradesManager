import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { Form, useNavigation } from "react-router";

import type { Route } from "./+types/admin.periodos";
import { Field, Notice, PrimaryButton, useFocusFirstInvalid } from "~/components/form";
import { getDb } from "~/db/client";
import { formatCalendarDate } from "~/lib/dates";
import type { TermErrors } from "~/lib/term-input";
import { createTerm, listTermsForAdmin, updateTerm } from "~/services/terms.server";
import { requireAllowed } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Periodos · Administración · GradesManager" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireAllowed(request, "manageTerms");
  const terms = await listTermsForAdmin(getDb(env.DB), actor);
  return {
    terms: terms.map((t) => ({
      ...t,
      startsLabel: formatCalendarDate(t.startsOn),
      endsLabel: formatCalendarDate(t.endsOn),
    })),
  };
}

type ActionData =
  | { ok: true; termId: string | null; message: string }
  | { ok: false; termId: string | null; errors: TermErrors };

export async function action({ request }: Route.ActionArgs): Promise<ActionData> {
  const { actor } = await requireAllowed(request, "manageTerms");
  const form = await request.formData();
  const input = {
    code: String(form.get("code") ?? ""),
    startsOn: String(form.get("startsOn") ?? ""),
    endsOn: String(form.get("endsOn") ?? ""),
  };
  const termId = form.get("termId") ? String(form.get("termId")) : null;
  const db = getDb(env.DB);
  const result = termId ? await updateTerm(db, actor, termId, input) : await createTerm(db, actor, input);
  if (!result.ok) return { ok: false, termId, errors: result.errors };
  return { ok: true, termId, message: termId ? "Periodo actualizado." : `Periodo ${input.code.trim().toUpperCase()} creado.` };
}

function TermFields({
  defaults,
  errors,
  idPrefix,
}: {
  defaults?: { code: string; startsOn: string; endsOn: string };
  errors?: TermErrors;
  idPrefix: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field
        id={`${idPrefix}-code`}
        label="Código"
        name="code"
        required
        defaultValue={defaults?.code}
        placeholder="2027A"
        maxLength={5}
        error={errors?.code}
      />
      <Field
        id={`${idPrefix}-starts`}
        label="Inicio"
        name="startsOn"
        type="date"
        required
        defaultValue={defaults?.startsOn}
        error={errors?.startsOn}
      />
      <Field
        id={`${idPrefix}-ends`}
        label="Fin"
        name="endsOn"
        type="date"
        required
        defaultValue={defaults?.endsOn}
        error={errors?.endsOn}
      />
    </div>
  );
}

export default function Periodos({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const saving = navigation.state === "submitting";
  const createRef = useRef<HTMLFormElement>(null);
  const createResult = actionData && actionData.termId === null ? actionData : undefined;

  useEffect(() => {
    if (createResult?.ok) createRef.current?.reset();
  }, [createResult]);
  useFocusFirstInvalid(createRef, createResult);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-serif text-lg font-semibold">Crear periodo</h2>
        <p className="max-w-[60ch] text-ink-muted">
          Las sesiones de cada grupo se generan entre la fecha de inicio y la de fin del periodo.
        </p>
        <Form ref={createRef} method="post" className="space-y-4" noValidate>
          <TermFields idPrefix="new" errors={createResult && !createResult.ok ? createResult.errors : undefined} />
          <PrimaryButton type="submit" disabled={saving}>
            {saving && !navigation.formData?.get("termId") ? "Creando…" : "Crear periodo"}
          </PrimaryButton>
        </Form>
        <Notice>{createResult?.ok ? createResult.message : undefined}</Notice>
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-lg font-semibold">Periodos ({loaderData.terms.length})</h2>
        {loaderData.terms.length === 0 ? (
          <p className="text-ink-muted">Todavía no hay periodos. Crea el primero arriba.</p>
        ) : (
          <ul className="border-t border-rule">
            {loaderData.terms.map((t) => (
              <TermRow
                key={t.id}
                term={t}
                result={actionData && actionData.termId === t.id ? actionData : undefined}
                saving={saving && navigation.formData?.get("termId") === t.id}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function TermRow({
  term,
  result,
  saving,
}: {
  term: { id: string; code: string; startsOn: string; endsOn: string; startsLabel: string; endsLabel: string };
  result: ActionData | undefined;
  saving: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstInvalid(formRef, result);
  return (
    <li className="border-b border-rule py-3">
      <details open={result !== undefined && !result.ok}>
        <summary
          aria-label={`Editar el periodo ${term.code}, del ${term.startsLabel} al ${term.endsLabel}`}
          className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-3"
        >
          <span>
            <span className="text-lg font-semibold">{term.code}</span>
            <span className="ml-3 text-ink-muted">
              {term.startsLabel} – {term.endsLabel}
            </span>
          </span>
          <span className="text-sm font-semibold underline">Editar</span>
        </summary>
        <Form ref={formRef} method="post" className="mt-3 space-y-4" noValidate>
          <input type="hidden" name="termId" value={term.id} />
          <TermFields idPrefix={term.id} defaults={term} errors={result && !result.ok ? result.errors : undefined} />
          <PrimaryButton type="submit" disabled={saving}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </PrimaryButton>
        </Form>
      </details>
      <div className="mt-2">
        <Notice>{result?.ok ? result.message : undefined}</Notice>
      </div>
    </li>
  );
}
