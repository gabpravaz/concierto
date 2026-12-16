import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSessionCookie,
  finishGithubAuthorization,
  listAuthorizedRepositories,
  readSession,
  requireSelectedRepository,
  selectRepository,
  startGithubAuthorization,
  type UserSession,
} from "./github.server";

const secret = "test-session-secret-that-is-at-least-32-characters";
const repository = {
  id: 42,
  name: "concierto",
  full_name: "gabpravaz/concierto",
  owner: { login: "gabpravaz" },
  private: false,
  default_branch: "main",
};

describe("GitHub repository authorization", () => {
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", secret);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("follows all repository pages", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      ...repository,
      id: index + 1,
      name: `repo-${index + 1}`,
      full_name: `gabpravaz/repo-${index + 1}`,
    }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(firstPage))
      .mockResolvedValueOnce(Response.json([repository]));
    vi.stubGlobal("fetch", fetchMock);

    const repositories = await listAuthorizedRepositories({
      github: { accessToken: "token", tokenType: "bearer" },
    });

    expect(repositories).toHaveLength(101);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("page=2");
  });

  it("rejects a submitted repository that is not in the authorized list", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([repository])));
    const initial = await sessionCookie({
      github: { accessToken: "token", tokenType: "bearer" },
    });
    const form = new URLSearchParams({ repositoryId: "999" });
    const request = new Request("http://localhost/api/github/repositories", {
      method: "POST",
      headers: {
        Cookie: initial,
        Origin: "http://localhost",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
    });

    await expect(selectRepository(request)).rejects.toMatchObject({ status: 403 });
  });

  it("stores an authorized selection in the encrypted session", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([repository])));
    const initial = await sessionCookie({
      github: { accessToken: "token", tokenType: "bearer" },
    });
    const form = new URLSearchParams({ repositoryId: "42" });
    const request = new Request("https://localhost/api/github/repositories", {
      method: "POST",
      headers: {
        Cookie: initial,
        Origin: "https://localhost",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
    });

    const result = await selectRepository(request);
    const cookie = result.headers["Set-Cookie"];
    const followUp = new Request("https://localhost/", {
      headers: { Cookie: cookie.split(";", 1)[0] },
    });

    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(readSession(followUp).selectedRepository).toMatchObject({
      id: 42,
      fullName: "gabpravaz/concierto",
    });
  });

  it("returns current repository metadata after a transfer or rename", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          ...repository,
          name: "renamed",
          full_name: "new-owner/renamed",
          owner: { login: "new-owner" },
        }),
      ),
    );

    const current = await requireSelectedRepository({
      github: { accessToken: "token", tokenType: "bearer" },
      selectedRepository: {
        id: 42,
        name: "concierto",
        fullName: "gabpravaz/concierto",
        owner: "gabpravaz",
        private: false,
        defaultBranch: "main",
      },
    });

    expect(current).toMatchObject({
      id: 42,
      owner: "new-owner",
      name: "renamed",
      fullName: "new-owner/renamed",
    });
  });

  it("preserves the session on a temporary GitHub forbidden response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));

    await expect(
      requireSelectedRepository({
        github: { accessToken: "token", tokenType: "bearer" },
        selectedRepository: {
          id: 42,
          name: "concierto",
          fullName: "gabpravaz/concierto",
          owner: "gabpravaz",
          private: false,
          defaultBranch: "main",
        },
      }),
    ).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("treats a forged session cookie as disconnected", async () => {
    const validCookie = await sessionCookie({
      github: { accessToken: "token", tokenType: "bearer" },
    });
    const [name, value] = validCookie.split("=");
    const parts = value.split(".");
    parts[1] = `${parts[1][0] === "A" ? "B" : "A"}${parts[1].slice(1)}`;
    const forged = `${name}=${parts.join(".")}`;
    const request = new Request("http://localhost/", { headers: { Cookie: forged } });

    expect(readSession(request)).toEqual({});
  });

  it("requires the OAuth state to match the encrypted session", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "client");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
    const initialRequest = new Request("http://localhost/auth/github");
    const start = await startGithubAuthorization(initialRequest);
    const startHeaders = new Headers(
      start instanceof Response ? start.headers : start.init?.headers,
    );
    const cookie = startHeaders.get("Set-Cookie")?.split(";", 1)[0];
    const callback = new Request("http://localhost/auth/github/callback?code=code&state=forged", {
      headers: { Cookie: cookie ?? "" },
    });

    const result = await finishGithubAuthorization(callback);

    expect(result instanceof Response ? result.status : result.init?.status).toBe(400);
    expect(
      readSession(new Request("http://localhost/", { headers: { Cookie: cookie ?? "" } })).oauth,
    ).toBeDefined();
  });
});

function sessionCookie(session: UserSession) {
  const request = new Request("http://localhost/");
  return Promise.resolve(createSessionCookie(request, session).split(";", 1)[0]);
}
