/**
 * The one place that decides who may do what. Every loader and action asks
 * `can` before reading or writing. Mirrors the permissions table in
 * docs/implementation-plan.md; terms are defined in CONTEXT.md.
 */

export type SectionRole = "teacher" | "teachingAssistant" | "student";

/** Who is asking, independent of any section. */
export type Actor = {
  /** Listed in the ADMIN_EMAILS secret: global access to every section. */
  isAdmin: boolean;
  /** Invited by an admin; may create sections. */
  isTeacher: boolean;
};

/** The section the action is about, from the actor's point of view. */
export type Scope = {
  role: SectionRole | null;
  /** For a teaching assistant grading: is this activity assigned to them? */
  assignedToActivity?: boolean;
  /** For grading: is the activity already published? Then only amendments apply. */
  published?: boolean;
};

export const ACTIONS = [
  // Global
  "manageTeachers",
  "manageTerms",
  "createSection",
  // Within a section
  "manageSection",
  "manageRoster",
  "editEvaluationPlan",
  "gradeActivity",
  "publishGrades",
  "takeAttendance",
  "excuseAbsence",
  "viewCurrentAndFinalGrades",
  "viewHistory",
  "viewOwnGrades",
  "viewOwnHistory",
] as const;

export type Action = (typeof ACTIONS)[number];

const TEACHER_ACTIONS: ReadonlySet<Action> = new Set([
  "manageSection",
  "manageRoster",
  "editEvaluationPlan",
  "gradeActivity",
  "publishGrades",
  "takeAttendance",
  "excuseAbsence",
  "viewCurrentAndFinalGrades",
  "viewHistory",
]);

const STUDENT_ACTIONS: ReadonlySet<Action> = new Set(["viewOwnGrades", "viewOwnHistory"]);

export function can(actor: Actor, action: Action, scope: Scope = { role: null }): boolean {
  if (actor.isAdmin) return true;

  switch (action) {
    case "manageTeachers":
    case "manageTerms":
      return false;
    case "createSection":
      return actor.isTeacher;
  }

  switch (scope.role) {
    case "teacher":
      // A deactivated teacher keeps their sections on record but cannot act in them.
      return actor.isTeacher && TEACHER_ACTIONS.has(action);
    case "teachingAssistant":
      if (action === "gradeActivity") return scope.assignedToActivity === true && scope.published !== true;
      return action === "takeAttendance";
    case "student":
      return STUDENT_ACTIONS.has(action);
    case null:
      return false;
  }
}
