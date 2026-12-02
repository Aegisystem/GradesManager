import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { Form, useNavigation } from "react-router";

import type { Route } from "./+types/admin.docentes";
import { Field, Notice, PrimaryButton, SecondaryButton } from "~/components/form";
import { getDb } from "~/db/client";
import { formatDay } from "~/lib/dates";
import { inviteTeacher, listTeachers, setTeacherActive } from "~/services/teachers.server";
import { requireAllowed } from "~/session.server";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Docentes · Administración · GradesManager" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireAllowed(request, "manageTeachers");
  const teachers = await listTeachers(getDb(env.DB), actor);
  return {
    teachers: teachers.map((t) => ({
      id: t.id,
      email: t.email,
      invitedOn: formatDay(t.invitedAt),
      active: t.deactivatedAt === null,
      hasSignedIn: t.hasSignedIn,
    })),
  };
}

const INVITE_MESSAGES = {
  invited: "Docente invitado. Cuando entre con ese correo verá sus grupos.",
  reactivated: "Ese correo estaba desactivado; quedó activo otra vez.",
  "already-active": "Ese correo ya es docente.",
} as const;

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireAllowed(request, "manageTeachers");
  const db = getDb(env.DB);
  const form = await request.formData();
  const intent = String(form.get("intent"));

  if (intent === "invite") {
    const result = await inviteTeacher(db, actor, String(form.get("email") ?? ""));
    return result.ok
      ? { ok: true as const, message: INVITE_MESSAGES[result.status] }
      : { ok: false as const, message: result.error };
  }
  if (intent === "deactivate" || intent === "reactivate") {
    await setTeacherActive(db, actor, String(form.get("teacherId")), intent === "reactivate");
    return {
      ok: true as const,
      message: intent === "reactivate" ? "Docente reactivado." : "Docente desactivado. Sus grupos se conservan.",
    };
  }
  return { ok: false as const, message: "Acción desconocida." };
}

export default function Docentes({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const inviting = navigation.formData?.get("intent") === "invite";
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (actionData?.ok) formRef.current?.reset();
  }, [actionData]);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Invitar docente</h2>
        <p className="max-w-[60ch] text-ink-muted">
          El docente entra con la cuenta de Google de este correo. Normalmente es su correo
          institucional.
        </p>
        <Form ref={formRef} method="post" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <input type="hidden" name="intent" value="invite" />
          <Field
            label="Correo del docente"
            name="email"
            type="email"
            required
            autoComplete="off"
            placeholder="nombre@unibague.edu.co"
            className="flex-1"
          />
          <PrimaryButton type="submit" disabled={inviting}>
            {inviting ? "Invitando…" : "Invitar"}
          </PrimaryButton>
        </Form>
        {actionData && <Notice tone={actionData.ok ? "ok" : "error"}>{actionData.message}</Notice>}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Docentes ({loaderData.teachers.length})</h2>
        {loaderData.teachers.length === 0 ? (
          <p className="text-ink-muted">Todavía no has invitado a ningún docente.</p>
        ) : (
          <ul className="border-t border-rule">
            {loaderData.teachers.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-rule py-3">
                <div className="min-w-0">
                  <p className={`truncate font-semibold ${t.active ? "" : "text-ink-muted line-through"}`}>
                    {t.email}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {t.active ? "Activo" : "Desactivado"} · invitado el {t.invitedOn} ·{" "}
                    {t.hasSignedIn ? "ya entró" : "aún no entra"}
                  </p>
                </div>
                <Form method="post">
                  <input type="hidden" name="teacherId" value={t.id} />
                  <SecondaryButton type="submit" name="intent" value={t.active ? "deactivate" : "reactivate"}>
                    {t.active ? "Desactivar" : "Reactivar"}
                  </SecondaryButton>
                </Form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
