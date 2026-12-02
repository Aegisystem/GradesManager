import { redirect } from "react-router";

import type { Route } from "./+types/admin._index";
import { requireAllowed } from "~/session.server";

export async function loader({ request }: Route.LoaderArgs) {
  await requireAllowed(request, "manageTeachers");
  return redirect("/admin/docentes");
}
