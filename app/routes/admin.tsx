import { NavLink, Outlet } from "react-router";

import type { Route } from "./+types/admin";
import { Placard } from "~/components/placard";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { requireAllowed } from "~/session.server";

export async function loader({ request }: Route.LoaderArgs) {
  const { user } = await requireAllowed(request, "manageTeachers");
  return { name: user.name || user.email };
}

const TABS = [
  { to: "/admin/docentes", label: "Docentes" },
  { to: "/admin/periodos", label: "Periodos" },
];

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <SiteHeader signedInName={loaderData.name} />
      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        <Placard tone="green" route="ADMIN" destination="Docentes y periodos académicos" headingLevel={1} />
        <nav aria-label="Administración" className="mt-6 flex gap-1 border-b border-rule-strong">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `-mb-px inline-flex min-h-11 items-center border border-b-0 px-4 text-sm font-semibold no-underline ${
                  isActive
                    ? "border-rule-strong bg-panel text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
        <div className="pt-6">
          <Outlet />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
