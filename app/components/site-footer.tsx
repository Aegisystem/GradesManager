import { Link } from "react-router";

/** `wide` matches the wide pages (grading grid, gradebook). */
export function SiteFooter({ wide = false }: { wide?: boolean }) {
  return (
    <footer className={`mx-auto mt-16 ${wide ? "max-w-6xl" : "max-w-3xl"} px-4 pb-10 sm:px-6`}>
      <nav
        aria-label="Enlaces legales"
        className="flex flex-wrap gap-x-6 gap-y-2 border-t border-rule pt-5 text-sm text-ink-muted"
      >
        <Link to="/" className="hover:text-ink">
          Inicio
        </Link>
        <Link to="/privacidad" className="hover:text-ink">
          Política de privacidad
        </Link>
        <Link to="/terminos" className="hover:text-ink">
          Términos de uso
        </Link>
      </nav>
    </footer>
  );
}
