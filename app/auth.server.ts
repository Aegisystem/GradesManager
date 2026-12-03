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
      // OAuth state in an encrypted cookie: a sign-in click writes nothing to D1.
      storeStateStrategy: "cookie",
    },
    user: {
      // Roles hang on the email, so only addresses Google has verified may sign in.
      validateUserInfo: ({ user }) =>
        user.emailVerified === true ? undefined : { error: "email_not_verified" },
    },
    // Endpoints GradesManager does not use. update-user would let anyone rename
    // themselves, and names are shown as authors in the History.
    disabledPaths: [
      "/update-user",
      "/update-session",
      "/change-email",
      "/delete-user",
      "/link-social",
      "/unlink-account",
      "/get-access-token",
      "/refresh-token",
      "/account-info",
      "/list-accounts",
    ],
    // Failed sign-ins land on our page, which explains the error in Spanish.
    onAPIError: { errorURL: `${env.BETTER_AUTH_URL}/entrar` },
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
