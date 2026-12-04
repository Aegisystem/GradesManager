import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/source-serif-4/opsz.css";

import type { Route } from "./+types/root";
import { SiteFooter } from "./components/site-footer";
import { SessionAwareSiteHeader } from "./components/site-header";
import { THEME_SCRIPT } from "./components/theme-picker";
import "./app.css";

export function Layout({ children }: { children: React.ReactNode }) {
  // The theme script sets data-theme before hydration, hence suppressHydrationWarning on <html>.
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#1f3c6e" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#15253f" media="(prefers-color-scheme: dark)" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Algo salió mal";
  let details = "Ocurrió un error inesperado.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "No encontramos la página que buscas."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <>
      <SessionAwareSiteHeader />
      <main className="mx-auto max-w-3xl px-4 pt-10 sm:px-6 sm:pt-14">
        <h1 className="text-3xl font-semibold">{message}</h1>
        <p className="mt-3">{details}</p>
        {stack && (
          <pre className="mt-6 w-full overflow-x-auto border border-rule p-4 text-sm">
            <code>{stack}</code>
          </pre>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
