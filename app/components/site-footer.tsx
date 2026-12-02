import { Link } from "react-router";

export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-gray-200 pt-6 text-sm text-gray-500 dark:border-gray-800">
      <nav aria-label="Enlaces legales" className="flex flex-wrap gap-x-6 gap-y-2">
        <Link to="/" className="hover:underline">
          Inicio
        </Link>
        <Link to="/privacidad" className="hover:underline">
          Política de privacidad
        </Link>
        <Link to="/terminos" className="hover:underline">
          Términos de uso
        </Link>
      </nav>
    </footer>
  );
}
