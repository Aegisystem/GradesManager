import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
