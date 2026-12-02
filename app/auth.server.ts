import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { getDb } from "~/db/client";
import { account, session, user, verification } from "~/db/schema";
import { withoutOAuthTokens, withoutSessionTracking } from "~/lib/privacy";

function createAuth() {
  return betterAuth({
    appName: "GradesManager",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(env.DB), {
      provider: "sqlite",
      schema: { user, session, account, verification },
    }),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        // Students often have a personal and an institutional account.
        prompt: "select_account",
      },
    },
    session: {
      // Saves a D1 read per request; the free D1 quota is shared with another project.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    account: {
      updateAccountOnSignIn: false,
    },
    advanced: {
      // Cloudflare sets this header; clients cannot forge it through Cloudflare.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    telemetry: { enabled: false },
    databaseHooks: {
      account: {
        create: { before: async (data) => ({ data: withoutOAuthTokens(data) }) },
        update: { before: async (data) => ({ data: withoutOAuthTokens(data) }) },
      },
      session: {
        create: { before: async (data) => ({ data: withoutSessionTracking(data) }) },
      },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

/** One Better Auth instance per isolate, created on first use. */
export function getAuth() {
  auth ??= createAuth();
  return auth;
}
