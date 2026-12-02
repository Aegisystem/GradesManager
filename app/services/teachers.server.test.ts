import { beforeEach, describe, expect, it } from "vitest";

import { user } from "~/db/schema";
import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { Forbidden } from "./forbidden";
import { inviteTeacher, isActiveTeacher, listTeachers, setTeacherActive } from "./teachers.server";

const admin: Actor = { isAdmin: true, isTeacher: false };
const teacherActor: Actor = { isAdmin: false, isTeacher: true };
const nobody: Actor = { isAdmin: false, isTeacher: false };

let db: ReturnType<typeof createTestDb>;
beforeEach(() => {
  db = createTestDb();
});

describe("inviteTeacher", () => {
  it("makes the invited email an active teacher, whatever its case", async () => {
    expect(await inviteTeacher(db, admin, " Docente@Example.EDU ")).toEqual({ ok: true, status: "invited" });
    expect(await isActiveTeacher(db, "docente@example.edu")).toBe(true);
  });

  it("does not duplicate an active teacher", async () => {
    await inviteTeacher(db, admin, "docente@example.edu");
    expect(await inviteTeacher(db, admin, "docente@example.edu")).toEqual({
      ok: true,
      status: "already-active",
    });
    expect(await listTeachers(db, admin)).toHaveLength(1);
  });

  it("reactivates a deactivated teacher", async () => {
    await inviteTeacher(db, admin, "docente@example.edu");
    const [row] = await listTeachers(db, admin);
    await setTeacherActive(db, admin, row.id, false);
    expect(await inviteTeacher(db, admin, "docente@example.edu")).toEqual({ ok: true, status: "reactivated" });
    expect(await isActiveTeacher(db, "docente@example.edu")).toBe(true);
  });

  it("rejects text that is not an email", async () => {
    const result = await inviteTeacher(db, admin, "docente");
    expect(result.ok).toBe(false);
  });

  it("is forbidden to anyone but an admin", async () => {
    for (const actor of [teacherActor, nobody]) {
      await expect(inviteTeacher(db, actor, "otro@example.edu")).rejects.toBeInstanceOf(Forbidden);
    }
    expect(await isActiveTeacher(db, "otro@example.edu")).toBe(false);
  });
});

describe("setTeacherActive", () => {
  it("removes teacher access without deleting the teacher", async () => {
    await inviteTeacher(db, admin, "docente@example.edu");
    const [row] = await listTeachers(db, admin);
    expect(await setTeacherActive(db, admin, row.id, false)).toEqual({ ok: true });
    expect(await isActiveTeacher(db, "docente@example.edu")).toBe(false);
    const [after] = await listTeachers(db, admin);
    expect(after.email).toBe("docente@example.edu");
    expect(after.deactivatedAt).toBeInstanceOf(Date);
  });

  it("is forbidden to anyone but an admin", async () => {
    await inviteTeacher(db, admin, "docente@example.edu");
    const [row] = await listTeachers(db, admin);
    await expect(setTeacherActive(db, teacherActor, row.id, false)).rejects.toBeInstanceOf(Forbidden);
    expect(await isActiveTeacher(db, "docente@example.edu")).toBe(true);
  });
});

describe("setTeacherActive with an unknown id", () => {
  it("reports that the teacher was not found", async () => {
    expect(await setTeacherActive(db, admin, "missing", false)).toEqual({
      ok: false,
      error: "No encontramos ese docente.",
    });
  });
});

describe("listTeachers", () => {
  it("tells whether each teacher has signed in yet", async () => {
    await inviteTeacher(db, admin, "entro@example.edu");
    await inviteTeacher(db, admin, "pendiente@example.edu");
    const now = new Date();
    await db.insert(user).values({
      id: "u1",
      name: "Persona de prueba",
      email: "entro@example.edu",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    const rows = await listTeachers(db, admin);
    expect(Object.fromEntries(rows.map((r) => [r.email, r.hasSignedIn]))).toEqual({
      "entro@example.edu": true,
      "pendiente@example.edu": false,
    });
  });

  it("is forbidden to anyone but an admin", async () => {
    await expect(listTeachers(db, nobody)).rejects.toBeInstanceOf(Forbidden);
  });
});
