import { beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "~/lib/permissions";
import { createTestDb } from "~/test/db";
import { actorFor, ensureAllowed } from "./actor.server";
import { inviteTeacher, listTeachers, setTeacherActive } from "./teachers.server";

const ADMINS = "admin@example.edu";
const admin: Actor = { isAdmin: true, isTeacher: false };

let db: ReturnType<typeof createTestDb>;
beforeEach(() => {
  db = createTestDb();
});

describe("actorFor", () => {
  it("makes a verified email listed in ADMIN_EMAILS an admin", async () => {
    expect(await actorFor(db, { email: "Admin@Example.edu", emailVerified: true }, ADMINS)).toEqual({
      isAdmin: true,
      isTeacher: false,
    });
  });

  it("makes a verified, invited email a teacher on sign-in", async () => {
    await inviteTeacher(db, admin, "docente@example.edu");
    expect(await actorFor(db, { email: "docente@example.edu", emailVerified: true }, ADMINS)).toEqual({
      isAdmin: false,
      isTeacher: true,
    });
  });

  it("drops teacher access once the teacher is deactivated", async () => {
    await inviteTeacher(db, admin, "docente@example.edu");
    const [row] = await listTeachers(db, admin);
    await setTeacherActive(db, admin, row.id, false);
    expect((await actorFor(db, { email: "docente@example.edu", emailVerified: true }, ADMINS)).isTeacher).toBe(false);
  });

  it("grants no role to an unverified email, even a listed or invited one", async () => {
    await inviteTeacher(db, admin, "admin@example.edu");
    expect(await actorFor(db, { email: "admin@example.edu", emailVerified: false }, ADMINS)).toEqual({
      isAdmin: false,
      isTeacher: false,
    });
  });
});

describe("ensureAllowed", () => {
  const teacher: Actor = { isAdmin: false, isTeacher: true };
  const nobody: Actor = { isAdmin: false, isTeacher: false };

  it("answers 404 to teachers and people with no role on admin actions", () => {
    for (const actor of [teacher, nobody]) {
      for (const action of ["manageTeachers", "manageTerms"] as const) {
        try {
          ensureAllowed(actor, action);
          expect.unreachable(`${action} allowed`);
        } catch (thrown) {
          expect((thrown as { init?: { status?: number } }).init?.status).toBe(404);
        }
      }
    }
  });

  it("lets the admin through", () => {
    expect(() => ensureAllowed(admin, "manageTeachers")).not.toThrow();
  });
});
