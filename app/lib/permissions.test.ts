import { describe, expect, it } from "vitest";

import { ACTIONS, can, type Action, type Actor, type SectionRole } from "./permissions";

const nobody: Actor = { isAdmin: false, isTeacher: false };
const admin: Actor = { isAdmin: true, isTeacher: false };
const invitedTeacher: Actor = { isAdmin: false, isTeacher: true };

/** Expected answers per role, straight from the permissions table in docs/implementation-plan.md. */
const TABLE: Record<SectionRole, Action[]> = {
  teacher: [
    "manageSection",
    "manageRoster",
    "editEvaluationPlan",
    "gradeActivity",
    "publishGrades",
    "takeAttendance",
    "excuseAbsence",
    "viewCurrentAndFinalGrades",
    "viewHistory",
  ],
  teachingAssistant: ["takeAttendance"],
  student: ["viewOwnGrades", "viewOwnHistory"],
};

describe("can", () => {
  it("lets the admin do everything, in any section", () => {
    for (const action of ACTIONS) {
      expect(can(admin, action), action).toBe(true);
      expect(can(admin, action, { role: "student" }), action).toBe(true);
    }
  });

  it("keeps global admin actions for admins only", () => {
    for (const actor of [nobody, invitedTeacher]) {
      expect(can(actor, "manageTeachers")).toBe(false);
      expect(can(actor, "manageTerms")).toBe(false);
    }
  });

  it("lets invited teachers create sections, and nobody else", () => {
    expect(can(invitedTeacher, "createSection")).toBe(true);
    expect(can(nobody, "createSection")).toBe(false);
  });

  it("denies every action to a person with no role in the section", () => {
    for (const action of ACTIONS) {
      expect(can(nobody, action), action).toBe(false);
      expect(can(nobody, action, { role: null }), action).toBe(false);
    }
  });

  for (const role of Object.keys(TABLE) as SectionRole[]) {
    it(`follows the permissions table for the ${role} role`, () => {
      const actor = role === "teacher" ? invitedTeacher : nobody;
      for (const action of ACTIONS) {
        if (action === "gradeActivity" && role === "teachingAssistant") continue;
        if (action === "createSection") continue;
        const expected = TABLE[role].includes(action);
        expect(can(actor, action, { role }), `${role} → ${action}`).toBe(expected);
      }
    });
  }

  it("gives a deactivated teacher nothing in the sections they teach", () => {
    for (const action of ACTIONS) {
      expect(can(nobody, action, { role: "teacher" }), action).toBe(false);
    }
  });

  it("lets a teaching assistant grade only the activities assigned to them", () => {
    const role = "teachingAssistant";
    expect(can(nobody, "gradeActivity", { role, assignedToActivity: true })).toBe(true);
    expect(can(nobody, "gradeActivity", { role, assignedToActivity: false })).toBe(false);
    expect(can(nobody, "gradeActivity", { role })).toBe(false);
  });

  it("stops a teaching assistant from grading once the activity is published", () => {
    const role = "teachingAssistant";
    expect(can(nobody, "gradeActivity", { role, assignedToActivity: true, published: true })).toBe(false);
    expect(can(nobody, "gradeActivity", { role, assignedToActivity: true, published: false })).toBe(true);
  });

  it("never lets a teaching assistant publish, amend, change weights or see final grades", () => {
    const scope = { role: "teachingAssistant" as const, assignedToActivity: true };
    for (const action of [
      "publishGrades",
      "editEvaluationPlan",
      "viewCurrentAndFinalGrades",
      "viewHistory",
      "excuseAbsence",
    ] as const) {
      expect(can(nobody, action, scope), action).toBe(false);
    }
  });
});
