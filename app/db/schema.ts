import { sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Key/value facts about the deployment itself (not domain data).
 * The walking skeleton reads `status` from here to prove D1 is wired up.
 */
export const appInfo = sqliteTable("app_info", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export * from "./auth-schema";
