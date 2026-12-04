import { env } from "cloudflare:workers";
import { useEffect, useRef } from "react";
import { Form, useNavigation } from "react-router";

import type { Route } from "./+types/admin.docentes";
import { Field, Notice, PrimaryButton, SecondaryButton, useFocusFirstInvalid } from "~/components/form";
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

type ActionData =
  | { intent: "invite"; ok: boolean; message: string }
  | { intent: "toggle"; teacherId: string; ok: boolean; message: string };

export async function action({ request }: Route.ActionArgs): Promise<ActionData> {
  const { actor } = await requireAllowed(request, "manageTeachers");
  const db = getDb(env.DB);
  const form = await request.formData();
  const intent = String(form.get("intent"));

  if (intent === "deactivate" || intent === "reactivate") {
    const teacherId = String(form.get("teacherId") ?? "");
    const result = await setTeacherActive(db, actor, teacherId, intent === "reactivate");
    if (!result.ok) return { intent: "toggle", teacherId, ok: false, message: result.error };
    return {
      intent: "toggle",
      teacherId,
      ok: true,
      message: intent === "reactivate" ? "Docente reactivado." : "Docente desactivado. Sus grupos se conservan.",
    };
  }
  const result = await inviteTeacher(db, actor, String(form.get("email") ?? ""));
  return result.ok
    ? { intent: "invite", ok: true, message: INVITE_MESSAGES[result.status] }
    : { intent: "invite", ok: false, message: result.error };
}

export default function Docentes({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const pendingIntent = navigation.formData?.get("intent");
  const pendingTeacher = navigation.formData?.get("teacherId");
  const formRef = useRef<HTMLFormElement>(null);
  const invite = actionData?.intent === "invite" ? actionData : undefined;

  useEffect(() => {
    if (invite?.ok) formRef.current?.reset();
  }, [invite]);
  useFocusFirstInvalid(formRef, invite);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-serif text-lg font-semibold">Invitar docente</h2>
        <p className="max-w-[60ch] text-ink-muted">
          El docente entra con la cuenta de Google de este correo. Normalmente es su correo
          institucional.
        </p>
        <Form ref={formRef} method="post" noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <input type="hidden" name="intent" value="invite" />
          <Field
            label="Correo del docente"
            name="email"
            type="email"
            required
            autoComplete="off"
            placeholder="nombre@unibague.edu.co"
            className="flex-1"
            error={invite && !invite.ok ? invite.message : undefined}
          />
          <PrimaryButton type="submit" disabled={pendingIntent === "invite"} className="sm:mt-7">
            {pendingIntent === "invite" ? "Invitando…" : "Invitar"}
          </PrimaryButton>
        </Form>
        <Notice>{invite?.ok ? invite.message : undefined}</Notice>
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-lg font-semibold">Docentes ({loaderData.teachers.length})</h2>
        {loaderData.teachers.length === 0 ? (
          <p className="text-ink-muted">Todavía no has invitado a ningún docente.</p>
        ) : (
          <ul className="border-t border-rule">
            {loaderData.teachers.map((t) => {
              const result = actionData?.intent === "toggle" && actionData.teacherId === t.id ? actionData : undefined;
              const busy = pendingTeacher === t.id;
              return (
                <li key={t.id} className="space-y-2 border-b border-rule py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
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
                      <SecondaryButton
                        type="submit"
                        name="intent"
                        value={t.active ? "deactivate" : "reactivate"}
                        disabled={busy}
                        aria-label={`${t.active ? "Desactivar" : "Reactivar"} a ${t.email}`}
                      >
                        {busy ? "Guardando…" : t.active ? "Desactivar" : "Reactivar"}
                      </SecondaryButton>
                    </Form>
                  </div>
                  <Notice tone={result?.ok === false ? "error" : "ok"}>{result?.message}</Notice>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
