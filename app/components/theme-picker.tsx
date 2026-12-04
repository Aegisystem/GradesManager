import { useEffect, useState } from "react";

/**
 * Claro / Oscuro / Sistema. The choice lives in this browser only
 * (localStorage), and THEME_SCRIPT applies it before the first paint so the
 * page never flashes the other theme. "Sistema" removes the attribute and
 * lets prefers-color-scheme decide.
 */
type Theme = "light" | "dark" | "system";

const KEY = "theme";
const OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
  { value: "system", label: "Sistema" },
];

/** Inlined in <head>; keep it tiny and dependency-free. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);

  function choose(next: Theme) {
    setTheme(next);
    const root = document.documentElement;
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // Private mode: the choice still applies to this page.
    }
    if (next === "system") delete root.dataset.theme;
    else root.dataset.theme = next;
  }

  return (
    <div role="group" aria-label="Tema" className="inline-flex items-center gap-2">
      <span>Tema</span>
      <span className="inline-flex rounded-md border border-rule p-0.5">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={theme === o.value}
            onClick={() => choose(o.value)}
            className="min-h-9 cursor-pointer rounded px-2.5 text-ink-muted hover:text-ink aria-pressed:bg-subtle aria-pressed:font-semibold aria-pressed:text-ink"
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}
