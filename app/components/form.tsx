import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type RefObject } from "react";

/** A labelled input with its error under it. 48px tall, 1px rule, small radius. */
export function Field({
  label,
  error,
  hint,
  className = "",
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
}) {
  const id = input.id ?? `field-${input.name}`;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="h-12 w-full rounded-md border border-rule-strong bg-panel px-3 text-base text-ink placeholder:text-ink-muted aria-invalid:border-alert"
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className="text-sm font-semibold text-alert">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-sm text-ink-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode };

/** Filled accent; the one main action of a form. */
export function PrimaryButton({ className = "", ...props }: ButtonProps) {
  return (
    <button
      className={`inline-flex h-12 cursor-pointer items-center justify-center rounded-md border border-accent bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-wait disabled:opacity-70 ${className}`}
      {...props}
    />
  );
}

/** Outlined; secondary or reversible actions. */
export function SecondaryButton({ className = "", ...props }: ButtonProps) {
  return (
    <button
      className={`inline-flex h-11 cursor-pointer items-center justify-center rounded-md border border-rule-strong bg-panel px-4 text-sm font-semibold text-ink hover:bg-subtle disabled:cursor-wait disabled:opacity-70 ${className}`}
      {...props}
    />
  );
}

/**
 * The result of the last action. The live region is always in the page, so
 * screen readers announce the message when it appears.
 */
export function Notice({ tone = "ok", children }: { tone?: "ok" | "error"; children?: ReactNode }) {
  return (
    <div aria-live="polite" aria-atomic="true">
      {children && (
        <p
          className={`rounded-md border px-4 py-3 text-sm font-semibold ${
            tone === "error" ? "border-alert text-alert" : "border-success text-ink"
          }`}
        >
          {children}
        </p>
      )}
    </div>
  );
}

/** After a submit that came back with errors, moves focus to the first invalid field. */
export function useFocusFirstInvalid(form: RefObject<HTMLFormElement | null>, result: unknown) {
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form, result]);
}
