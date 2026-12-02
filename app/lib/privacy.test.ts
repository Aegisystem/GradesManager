import { describe, expect, it } from "vitest";

import { withoutOAuthTokens, withoutSessionTracking } from "./privacy";

describe("withoutOAuthTokens", () => {
  it("drops every token Google returns and keeps the account link", () => {
    const account = {
      accountId: "google-123",
      providerId: "google",
      userId: "u1",
      accessToken: "a",
      refreshToken: "r",
      idToken: "i",
      accessTokenExpiresAt: new Date(),
      refreshTokenExpiresAt: new Date(),
      scope: "openid email profile",
    };
    expect(withoutOAuthTokens(account)).toEqual({
      accountId: "google-123",
      providerId: "google",
      userId: "u1",
      accessToken: null,
      refreshToken: null,
      idToken: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
      scope: "openid email profile",
    });
  });
});

describe("withoutSessionTracking", () => {
  it("drops the IP address and user agent from a session", () => {
    const session = { token: "t", userId: "u1", ipAddress: "203.0.113.7", userAgent: "Firefox" };
    expect(withoutSessionTracking(session)).toEqual({
      token: "t",
      userId: "u1",
      ipAddress: null,
      userAgent: null,
    });
  });
});
