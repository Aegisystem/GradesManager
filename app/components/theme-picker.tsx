import { useEffect, useState, type ReactNode } from "react";

/**
 * Claro / Oscuro / Sistema. The choice lives in this browser only
 * (localStorage), and THEME_SCRIPT applies it before the first paint so the
 * page never flashes the other theme. "Sistema" removes the attribute and
 * lets prefers-color-scheme decide.
 */
type Theme = "light" | "dark" | "system";

const KEY = "theme";
const OPTIONS: { value: Theme; label: string; icon: ReactNode }[] = [
  {
    value: "light",
    label: "Claro",
    icon: (
      <>
        <circle cx="10" cy="10" r="3.2" />
        <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" strokeLinecap="round" />
      </>
    ),
  },
  { value: "dark", label: "Oscuro", icon: <path d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4z" strokeLinejoin="round" /> },
  {
    value: "system",
    label: "Sistema",
    icon: (
      <>
        <rect x="2.8" y="3.8" width="14.4" height="9.6" rx="1" />
        <path d="M7.5 16.5h5M10 13.4v3.1" strokeLinecap="round" />
      </>
    ),
  },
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

  // In the navy masthead: three drawn icons, each named for screen readers and in its tooltip.
  return (
    <div role="group" aria-label="Tema" className="inline-flex shrink-0 rounded-md border border-white/20 p-0.5">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={theme === o.value}
          aria-label={o.label}
          title={`Tema ${o.label.toLowerCase()}`}
          onClick={() => choose(o.value)}
          className="grid size-8 cursor-pointer place-items-center rounded text-white/70 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white aria-pressed:bg-white/15 aria-pressed:text-white"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-[18px]">
            {o.icon}
          </svg>
        </button>
      ))}
    </div>
  );
}
