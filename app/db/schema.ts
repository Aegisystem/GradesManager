import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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
