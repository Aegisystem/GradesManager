import { Link } from "react-router";

import { ThemePicker } from "./theme-picker";

/** `wide` matches the wide pages (grading grid, gradebook). */
export function SiteFooter({ wide = false }: { wide?: boolean }) {
  return (
    <footer className={`mx-auto mt-16 ${wide ? "max-w-6xl" : "max-w-3xl"} px-4 pb-10 sm:px-6`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-rule pt-5 text-sm text-ink-muted">
        <nav aria-label="Enlaces legales" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link to="/" className="text-ink-muted hover:text-ink">
            Inicio
          </Link>
          <Link to="/privacidad" className="text-ink-muted hover:text-ink">
            Política de privacidad
          </Link>
          <Link to="/terminos" className="text-ink-muted hover:text-ink">
            Términos de uso
          </Link>
        </nav>
        <ThemePicker />
      </div>
    </footer>
  );
}
