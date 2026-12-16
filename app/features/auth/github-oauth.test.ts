import { afterEach, describe, expect, it, vi } from "vitest";
import {
  completeGitHubOAuth,
  disconnectGitHub,
  getGitHubConnection,
  startGitHubOAuth,
} from "./github-oauth.server";

const environment = {
  AUTH_SESSION_SECRET: "test-session-secret-that-is-at-least-32-characters",
  GITHUB_CLIENT_ID: "test-client-id",
  GITHUB_CLIENT_SECRET: "test-client-secret",
  GITHUB_OAUTH_CALLBACK_URL: "https://concierto.example/api/github/callback",
} satisfies NodeJS.ProcessEnv;

function setCookie(response: Response, name: string): string {
  const value = response.headers.getSetCookie().find((header) => header.startsWith(`${name}=`));
  if (!value) throw new Error(`Missing ${name} cookie.`);
  return value.split(";", 1)[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GitHub OAuth", () => {
  it("starts OAuth with PKCE and an encrypted, secure state cookie", () => {
    const response = startGitHubOAuth(
      new Request("https://concierto.example/api/github/connect"),
      environment,
    );
    const location = new URL(response.headers.get("location") || "");
    const stateCookie = response.headers
      .getSetCookie()
      .find((header) => header.startsWith("__Host-concierto-oauth="));

    expect(response.status).toBe(302);
    expect(location.origin + location.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(location.searchParams.get("client_id")).toBe(environment.GITHUB_CLIENT_ID);
    expect(location.searchParams.get("state")).toHaveLength(43);
    expect(location.searchParams.get("code_challenge")).toBeTruthy();
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(stateCookie).toContain("; HttpOnly");
    expect(stateCookie).toContain("; Secure");
    expect(stateCookie).toContain("; SameSite=Lax");
    expect(stateCookie).not.toContain(environment.GITHUB_CLIENT_SECRET);
  });

  it("rejects a callback whose state does not match the browser", async () => {
    const start = startGitHubOAuth(
      new Request("https://concierto.example/api/github/connect"),
      environment,
    );
    const response = await completeGitHubOAuth(
      new Request("https://concierto.example/api/github/callback?code=abc&state=wrong", {
        headers: { Cookie: setCookie(start, "__Host-concierto-oauth") },
      }),
      environment,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "invalid_oauth_state" },
    });
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("exchanges the code server-side and creates an encrypted session", async () => {
    const start = startGitHubOAuth(
      new Request("https://concierto.example/api/github/connect"),
      environment,
    );
    const location = new URL(start.headers.get("location") || "");
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        access_token: "github-token-that-must-not-reach-the-client",
        token_type: "bearer",
        scope: "repo,read:user",
        expires_in: 3600,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const callback = await completeGitHubOAuth(
      new Request(
        `https://concierto.example/api/github/callback?code=code-123&state=${location.searchParams.get("state")}`,
        {
          headers: { Cookie: setCookie(start, "__Host-concierto-oauth") },
        },
      ),
      environment,
    );
    const sessionCookie = setCookie(callback, "__Host-concierto-session");

    expect(callback.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://github.com/login/oauth/access_token",
      expect.objectContaining({ method: "POST" }),
    );
    const requestBody = String(fetchMock.mock.calls[0][1]?.body);
    expect(requestBody).toContain("code_verifier=");
    expect(requestBody).toContain(`client_secret=${environment.GITHUB_CLIENT_SECRET}`);
    expect(sessionCookie).not.toContain("github-token-that-must-not-reach-the-client");

    const state = getGitHubConnection(
      new Request("https://concierto.example/api/github/connection", {
        headers: { Cookie: sessionCookie },
      }),
      environment,
    );
    await expect(state.json()).resolves.toMatchObject({ connected: true });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const disconnected = await disconnectGitHub(
      new Request("https://concierto.example/api/github/disconnect", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: "https://concierto.example",
        },
      }),
      environment,
    );
    expect(disconnected.status).toBe(200);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "https://api.github.com/applications/test-client-id/token",
      expect.objectContaining({ method: "DELETE" }),
    );
    const replay = getGitHubConnection(
      new Request("https://concierto.example/api/github/connection", {
        headers: { Cookie: sessionCookie },
      }),
      environment,
    );
    await expect(replay.json()).resolves.toEqual({ connected: false });
  });

  it("does not start without actionable server configuration", () => {
    expect(() =>
      startGitHubOAuth(new Request("https://concierto.example/api/github/connect"), {
        ...environment,
        GITHUB_CLIENT_SECRET: "",
      }),
    ).toThrow(/GITHUB_CLIENT_SECRET/);
  });

  it("disconnects server credentials and rejects cross-site requests", async () => {
    const denied = await disconnectGitHub(
      new Request("https://concierto.example/api/github/disconnect", {
        method: "POST",
        headers: { Origin: "https://attacker.example" },
      }),
    );
    expect(denied.status).toBe(403);

    const response = await disconnectGitHub(
      new Request("https://concierto.example/api/github/disconnect", {
        method: "POST",
        headers: { Origin: "https://concierto.example" },
      }),
    );
    expect(response.headers.getSetCookie()).toEqual(
      expect.arrayContaining([
        expect.stringContaining("__Host-concierto-session=;"),
        expect.stringContaining("__Host-concierto-oauth=;"),
      ]),
    );
    await expect(response.json()).resolves.toEqual({ connected: false });
  });

  it("retains the session when GitHub revocation fails so disconnect can be retried", async () => {
    const start = startGitHubOAuth(
      new Request("https://concierto.example/api/github/connect"),
      environment,
    );
    const location = new URL(start.headers.get("location") || "");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "retryable-token" }))
        .mockResolvedValueOnce(new Response(null, { status: 502 })),
    );
    const callback = await completeGitHubOAuth(
      new Request(
        `https://concierto.example/api/github/callback?code=code-123&state=${location.searchParams.get("state")}`,
        { headers: { Cookie: setCookie(start, "__Host-concierto-oauth") } },
      ),
      environment,
    );

    const response = await disconnectGitHub(
      new Request("https://concierto.example/api/github/disconnect", {
        method: "POST",
        headers: {
          Cookie: setCookie(callback, "__Host-concierto-session"),
          Origin: "https://concierto.example",
        },
      }),
      environment,
    );

    expect(response.status).toBe(502);
    expect(response.headers.get("set-cookie")).not.toContain("__Host-concierto-session=");
  });
});
