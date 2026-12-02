import { defineConfig } from "drizzle-kit";

// Drizzle generates SQL migrations; Wrangler applies them to D1
// (`npm run db:migrate:local` / `npm run db:migrate:remote`).
export default defineConfig({
  dialect: "sqlite",
  schema: "./app/db/schema.ts",
  out: "./drizzle/migrations",
});
