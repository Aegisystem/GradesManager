import { useEffect, useRef } from "react";
import { Form, useNavigation } from "react-router";

import { Field, Notice, PrimaryButton, useFocusFirstInvalid } from "~/components/form";
import { formatPercent, percentInput } from "~/lib/plan/weights";

type Result = { key: string; ok: boolean; error?: string; field?: string } | undefined;

/** Every weight in a set, edited together so the total stays at 100 %. Fields are named `w:<id>`. */
export function weightsFrom(form: FormData): Record<string, string> {
  return Object.fromEntries([...form.entries()].filter(([k]) => k.startsWith("w:")).map(([k, v]) => [k.slice(2), String(v)]));
}

/**
 * Changes all the weights of the plan or of a rubric at once. Once grades are
 * published this is a Plan Change: it asks for the reason students will read.
 */
export function ReweightForm({
  formKey,
  intent,
  summary,
  rows,
  reasonRequired,
  result,
}: {
  formKey: string;
  intent: string;
  summary: string;
  rows: { id: string; name: string; weight: number }[];
  reasonRequired: boolean;
  result: Result;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const mine = result?.key === formKey ? result : undefined;
  const failed = mine && !mine.ok ? mine : undefined;
  useFocusFirstInvalid(ref, failed);
  // After a successful change, clear the reason so it is never sent twice by mistake.
  useEffect(() => {
    if (mine?.ok) ref.current?.reset();
  }, [mine]);
  const busy = useNavigation().formData?.get("key") === formKey;
  const total = rows.reduce((sum, r) => sum + r.weight, 0);
  return (
    <details open={failed !== undefined} className="rounded-md border border-rule bg-panel">
      <summary className="inline-flex min-h-11 w-full cursor-pointer items-center px-4 font-semibold underline sm:px-5">{summary}</summary>
      <Form ref={ref} method="post" noValidate className="space-y-4 border-t border-rule px-4 py-4 sm:px-5">
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name="key" value={formKey} />
        <p className="text-sm text-ink-muted">
          Ahora suman {formatPercent(total)}. Cambia los que necesites; al guardar deben sumar 100 %.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <Field
              key={r.id}
              id={`${formKey}-${r.id}`}
              label={`${r.name} (%)`}
              name={`w:${r.id}`}
              inputMode="decimal"
              defaultValue={percentInput(r.weight)}
              error={failed?.field === r.id ? failed.error : undefined}
            />
          ))}
        </div>
        {reasonRequired && (
          <Field
            id={`${formKey}-reason`}
            label="Motivo del cambio"
            name="reason"
            maxLength={500}
            hint="Ya hay notas publicadas: tus estudiantes verán este cambio, el motivo y quién lo hizo."
            error={failed?.field === "reason" ? failed.error : undefined}
          />
        )}
        <Notice tone="error">{failed && failed.field === undefined ? failed.error : undefined}</Notice>
        <PrimaryButton type="submit" disabled={busy}>
          {busy ? "Guardando…" : reasonRequired ? "Guardar cambio de plan" : "Guardar pesos"}
        </PrimaryButton>
      </Form>
    </details>
  );
}
