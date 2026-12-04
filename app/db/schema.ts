import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Key/value facts about the deployment itself (not domain data).
 * The walking skeleton reads `status` from here to prove D1 is wired up.
 */
export const appInfo = sqliteTable("app_info", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export * from "./auth-schema";

/** People an admin invited to teach. Matched to a Google account by email. */
export const teacher = sqliteTable("teacher", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  invitedAt: integer("invited_at", { mode: "timestamp_ms" }).notNull(),
  // Deactivated teachers lose access; nothing they created is deleted.
  deactivatedAt: integer("deactivated_at", { mode: "timestamp_ms" }),
});

/** An academic semester, e.g. 2027A. Dates are ISO calendar dates (YYYY-MM-DD). */
export const term = sqliteTable("term", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  startsOn: text("starts_on").notNull(),
  endsOn: text("ends_on").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** A subject taught by one teacher in one term to a roster (e.g. 22A57 Gr 01 – 2027A). */
export const section = sqliteTable(
  "section",
  {
    id: text("id").primaryKey(),
    termId: text("term_id")
      .notNull()
      .references(() => term.id),
    subjectCode: text("subject_code").notNull(),
    subjectName: text("subject_name").notNull(),
    sectionNumber: text("section_number").notNull(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => teacher.id),
    // The teacher's name as printed on the MATR43, for students to read.
    teacherName: text("teacher_name"),
    // Closed after final grades are reported: read-only until reopened with a reason (CONTEXT.md: Closed).
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
    // Weekdays the section meets, 1 (Monday) to 7 (Sunday), as JSON; null until the teacher sets it.
    schedule: text("schedule", { mode: "json" }).$type<number[]>(),
    // A fresh random id on every Plan Change; a change applies only if it set this, so two at once never mix.
    planRevision: text("plan_revision"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("section_term_subject_number_idx").on(t.termId, t.subjectCode, t.sectionNumber),
    index("section_teacher_idx").on(t.teacherId),
  ],
);

/** A student on a section's roster. Only code, name and institutional email are kept. */
export const enrollment = sqliteTable(
  "enrollment",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id, { onDelete: "cascade" }),
    studentCode: text("student_code").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    // Order in the MATR43; exports keep it.
    position: integer("position").notNull(),
    withdrawnAt: integer("withdrawn_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("enrollment_section_code_idx").on(t.sectionId, t.studentCode),
    index("enrollment_email_idx").on(t.email),
  ],
);

/** A reporting slice of the term (corte). Sections start with three. */
export const gradingPeriod = sqliteTable(
  "grading_period",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    // Date the university expects this period's grades (YYYY-MM-DD), if known.
    reportsOn: text("reports_on"),
  },
  // Unique so concurrent first visits cannot create the default periods twice.
  (t) => [uniqueIndex("grading_period_section_position_idx").on(t.sectionId, t.position)],
);

/** A part of the evaluation plan with a weight in the final grade. Weights are basis points (10000 = 100%). */
export const category = sqliteTable(
  "category",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id, { onDelete: "cascade" }),
    gradingPeriodId: text("grading_period_id")
      .notNull()
      .references(() => gradingPeriod.id),
    name: text("name").notNull(),
    weight: integer("weight").notNull(),
    // "single": a standalone activity with its own weight (one activity, same name); "group": activities averaged.
    kind: text("kind", { enum: ["group", "single"] }).notNull().default("group"),
    position: integer("position").notNull(),
  },
  (t) => [index("category_section_idx").on(t.sectionId), index("category_period_idx").on(t.gradingPeriodId)],
);

/** Something concrete a student does that gets graded. */
export const activity = sqliteTable(
  "activity",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => category.id),
    name: text("name").notNull(),
    briefUrl: text("brief_url"),
    requiresOnTime: integer("requires_on_time", { mode: "boolean" }).notNull().default(true),
    // Graded once per Team and copied to each member at grading time (CONTEXT.md: Team, Override).
    byTeam: integer("by_team", { mode: "boolean" }).notNull().default(false),
    position: integer("position").notNull(),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    // The user who published; History (issue #13) shows it.
    publishedBy: text("published_by"),
  },
  (t) => [index("activity_section_idx").on(t.sectionId), index("activity_category_idx").on(t.categoryId)],
);

/** One graded aspect of an activity. Scale criteria are graded 0–5; points criteria out of maxPoints (hundredths). */
export const criterion = sqliteTable(
  "criterion",
  {
    id: text("id").primaryKey(),
    activityId: text("activity_id")
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    weight: integer("weight").notNull(),
    kind: text("kind", { enum: ["scale", "points"] }).notNull(),
    maxPoints: integer("max_points"),
    position: integer("position").notNull(),
  },
  (t) => [index("criterion_activity_idx").on(t.activityId)],
);

/** A student's value on one criterion, in hundredths (0–500 for 0–5 criteria, 0–maxPoints for points). */
export const criterionGrade = sqliteTable(
  "criterion_grade",
  {
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id, { onDelete: "cascade" }),
    criterionId: text("criterion_id")
      .notNull()
      .references(() => criterion.id, { onDelete: "cascade" }),
    value: integer("value").notNull(),
    gradedBy: text("graded_by").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.enrollmentId, t.criterionId] }), index("criterion_grade_criterion_idx").on(t.criterionId)],
);

/** Per-student marks on an activity: late submission, not submitted, feedback. */
export const activityMark = sqliteTable(
  "activity_mark",
  {
    activityId: text("activity_id")
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id, { onDelete: "cascade" }),
    late: integer("late", { mode: "boolean" }).notNull().default(false),
    notSubmitted: integer("not_submitted", { mode: "boolean" }).notNull().default(false),
    feedback: text("feedback"),
    // Set when this member's row was graded on its own in a team activity: team grades no longer overwrite it.
    override: integer("override", { mode: "boolean" }).notNull().default(false),
    // A fresh random id on every save; a save's criterion writes follow only if its own revision is in place.
    revision: text("revision"),
    updatedBy: text("updated_by").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    // Exempt («No cuenta»): this activity leaves the student's group average. Last, as the migration appends it.
    exempt: integer("exempt", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.activityId, t.enrollmentId] })],
);

/**
 * The section's History: every amendment, first grade after publishing, plan
 * change, publication and reopening. Append-only: triggers in migration 0009
 * refuse UPDATE and DELETE. Names and values are copied into `details`, so an
 * entry still reads right after the activity or student changes.
 */
export const historyEntry = sqliteTable(
  "history_entry",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id),
    kind: text("kind", { enum: ["amendment", "first-grade", "plan-change", "publication", "closing", "reopening", "bonus"] }).notNull(),
    // The user who made the change (an admin appears under their own name).
    authorId: text("author_id").notNull(),
    // Set for entries about one student's grade; plan changes and publications concern everyone.
    enrollmentId: text("enrollment_id"),
    activityId: text("activity_id"),
    reason: text("reason"),
    details: text("details", { mode: "json" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("history_section_idx").on(t.sectionId, t.createdAt), index("history_enrollment_idx").on(t.enrollmentId)],
);

/**
 * Bonus Points (CONTEXT.md): thousandths added to a student's final grade, each
 * with a reason. Removing one keeps the row (removedAt), so nothing is lost.
 */
export const bonusPoint = sqliteTable(
  "bonus_point",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    removedBy: text("removed_by"),
    removedAt: integer("removed_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("bonus_point_section_idx").on(t.sectionId), index("bonus_point_enrollment_idx").on(t.enrollmentId)],
);

/** A Teaching Assistant (monitor) the teacher invited to a section by email. Removing keeps the row. */
export const teachingAssistant = sqliteTable(
  "teaching_assistant",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id),
    email: text("email").notNull(),
    invitedAt: integer("invited_at", { mode: "timestamp_ms" }).notNull(),
    removedAt: integer("removed_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("teaching_assistant_section_idx").on(t.sectionId), index("teaching_assistant_email_idx").on(t.email)],
);

/** Which activities a teaching assistant may grade (before they are published). */
export const assistantActivity = sqliteTable(
  "assistant_activity",
  {
    assistantId: text("assistant_id")
      .notNull()
      .references(() => teachingAssistant.id),
    activityId: text("activity_id")
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.assistantId, t.activityId] })],
);

/**
 * One class of a section on a date (CONTEXT.md: Session). Planned ones come
 * from the schedule; extra ones the teacher adds. A cancelled session does
 * not count as planned. Once attendance is taken (takenAt) a schedule change
 * never touches it.
 */
export const classSession = sqliteTable(
  "class_session",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id),
    date: text("date").notNull(),
    kind: text("kind", { enum: ["planned", "extra"] }).notNull(),
    cancelledAt: integer("cancelled_at", { mode: "timestamp_ms" }),
    takenAt: integer("taken_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("class_session_section_date_idx").on(t.sectionId, t.date)],
);

/** A student's absence from a session (CONTEXT.md: Absence, Excused Absence). */
export const absence = sqliteTable(
  "absence",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => classSession.id),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id),
    excused: integer("excused", { mode: "boolean" }).notNull().default(false),
    recordedBy: text("recorded_by").notNull(),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.enrollmentId] }), index("absence_enrollment_idx").on(t.enrollmentId)],
);

/** Students of a section who work together (CONTEXT.md: Team). A student is in at most one team per section. */
export const team = sqliteTable(
  "team",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("team_section_idx").on(t.sectionId)],
);

export const teamMember = sqliteTable(
  "team_member",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => enrollment.id)
      .unique(),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.enrollmentId] })],
);
