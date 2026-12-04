import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";

import type { Route } from "./+types/estado";
import { getDb } from "~/db/client";
import { appInfo } from "~/db/schema";
import { describeDatabaseStatus } from "~/lib/database-status";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Estado · GradesManager" },
    { name: "robots", content: "noindex" },
  ];
}

export async function loader() {
  const db = getDb(env.DB);
  const row = await db
    .select({ value: appInfo.value })
    .from(appInfo)
    .where(eq(appInfo.key, "status"))
    .get();
  return { status: describeDatabaseStatus(row?.value) };
}

export default function Estado({ loaderData }: Route.ComponentProps) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="font-serif text-3xl font-semibold">Estado del servicio</h1>
      <p className="text-sm text-gray-500">
        Estado de la base: <span data-testid="db-status">{loaderData.status}</span>
      </p>
    </main>
  );
}
