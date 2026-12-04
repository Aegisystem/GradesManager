import { env } from "cloudflare:workers";

import type { Route } from "./+types/grupos.exportar.datos";
import { getDb } from "~/db/client";
import { Forbidden } from "~/services/forbidden";
import { getGradebook } from "~/services/section-grades.server";
import { getSectionHeader } from "~/services/sections.server";
import { requireSignedIn } from "~/session.server";

/**
 * The section's gradebook in detail, as JSON, for the download buttons on
 * the Sábana and on Calificar: they build their files in the browser, so the
 * detail is read only when someone asks for one. Teachers and admins only.
 */
export async function loader({ request, params }: Route.LoaderArgs) {
  const { user, actor } = await requireSignedIn(request);
  const db = getDb(env.DB);
  const notFound = () => Response.json({ error: "No encontramos el grupo." }, { status: 404 });
  try {
    const [book, section] = await Promise.all([
      getGradebook({ db, actor, person: { email: user.email, emailVerified: true }, sectionId: params.sectionId }, { detail: true }),
      getSectionHeader(db, params.sectionId),
    ]);
    if (!section) return notFound();
    const { subjectCode, subjectName, sectionNumber, termCode, teacherName } = section;
    return Response.json(
      { section: { subjectCode, subjectName, sectionNumber, termCode, teacherName }, book },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof Forbidden) return notFound();
    throw error;
  }
}
