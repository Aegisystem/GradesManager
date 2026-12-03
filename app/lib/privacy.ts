/**
 * GradesManager only needs to know who signed in. These helpers strip data
 * Better Auth would otherwise store (see the privacy policy).
 */

const OAUTH_TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "idToken",
  "accessTokenExpiresAt",
  "refreshTokenExpiresAt",
] as const;

/** Google's OAuth tokens are never used after sign-in, so they are not stored. */
export function withoutOAuthTokens<T extends object>(account: T): T {
  const copy = { ...account } as Record<string, unknown>;
  for (const field of OAUTH_TOKEN_FIELDS) copy[field] = null;
  return copy as T;
}

/** Sessions don't keep the IP address or browser of the person. */
export function withoutSessionTracking<T extends object>(session: T): T {
  return { ...session, ipAddress: null, userAgent: null };
}
