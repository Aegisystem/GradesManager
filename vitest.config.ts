import { defineConfig } from "vitest/config";

// Kept apart from vite.config.ts so unit tests don't boot the Cloudflare
// and React Router plugins. Pure modules (like the grade engine) test here.
export default defineConfig({
  test: {
    include: ["app/**/*.test.ts", "workers/**/*.test.ts"],
  },
  resolve: {
    alias: { "~": new URL("./app", import.meta.url).pathname },
  },
});
