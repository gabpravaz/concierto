import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { data, redirect } from "react-router";
import { z } from "zod";
import {
  type Repository,
  type RepositoryListResponse,
  repositorySchema,
  repositorySelectionSchema,
} from "./contract";

const sessionCookieName = "concierto_session";
const sessionMaxAge = 60 * 60 * 24 * 30;

const sessionSchema = z.object({
  github: z
    .object({
      accessToken: z.string().min(1),
      tokenType: z.string().min(1).default("bearer"),
    })
    .optional(),
  oauth: z
    .object({
      state: z.string().min(1),
      codeVerifier: z.string().min(1),
    })
    .optional(),
  selectedRepository: repositorySchema.optional(),
});

export type UserSession = z.infer<typeof sessionSchema>;

const githubRepositorySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  full_name: z.string(),
  owner: z.object({ login: z.string() }),
  private: z.boolean(),
  default_branch: z.string(),
});

function toRepository(repository: z.infer<typeof githubRepositorySchema>): Repository {
  return {
    id: repository.id,
    name: repository.name,
    fullName: repository.full_name,
    owner: repository.owner.login,
    private: repository.private,
    defaultBranch: repository.default_branch,
  };
}

class ConfigurationError extends Error {}

export class GithubAccessError extends Error {
  constructor(
    readonly kind: "not_connected" | "repository_required" | "access_revoked" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

function readSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new ConfigurationError("SESSION_SECRET must be configured with at least 32 characters.");
  }
  return createHash("sha256").update(secret).digest();
}

function parseCookies(header: string | null) {
  return Object.fromEntries(
    (header ?? "").split(";").flatMap((cookie) => {
      const separator = cookie.indexOf("=");
      if (separator < 0) return [];
      return [[cookie.slice(0, separator).trim(), cookie.slice(separator + 1).trim()]];
    }),
  );
}

function encryptSession(session: UserSession) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", readSecret(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(session), "utf8"), cipher.final()]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

function decryptSession(value: string | undefined): UserSession {
  if (!value) return {};
  try {
    const [iv, authTag, encrypted, ...rest] = value.split(".");
    if (!iv || !authTag || !encrypted || rest.length > 0) return {};
    const decipher = createDecipheriv("aes-256-gcm", readSecret(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(authTag, "base64url"));
    const decoded = Buffer.concat([
      decipher.update(Buffer.from(encrypted, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = sessionSchema.safeParse(JSON.parse(decoded));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export function readSession(request: Request) {
  return decryptSession(parseCookies(request.headers.get("Cookie"))[sessionCookieName]);
}

export function createSessionCookie(request: Request, session: UserSession) {
  const attributes = [
    `${sessionCookieName}=${encryptSession(session)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${sessionMaxAge}`,
  ];
  if (new URL(request.url).protocol === "https:") attributes.push("Secure");
  return attributes.join("; ");
}

export function clearSessionCookie(request: Request) {
  const attributes = [`${sessionCookieName}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (new URL(request.url).protocol === "https:") attributes.push("Secure");
  return attributes.join("; ");
}

function githubConfiguration(request: Request) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const callbackUrl =
    process.env.GITHUB_OAUTH_CALLBACK_URL ?? new URL("/auth/github/callback", request.url).href;
  if (!clientId || !clientSecret) {
    throw new ConfigurationError(
      "GitHub OAuth requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on the server.",
    );
  }
  return {
    clientId,
    clientSecret,
    callbackUrl,
    authorizeUrl:
      process.env.GITHUB_OAUTH_AUTHORIZE_URL ?? "https://github.com/login/oauth/authorize",
    tokenUrl: process.env.GITHUB_OAUTH_TOKEN_URL ?? "https://github.com/login/oauth/access_token",
  };
}

function githubApiUrl(path: string) {
  const baseUrl = process.env.GITHUB_API_URL ?? "https://api.github.com";
  return new URL(path, `${baseUrl.replace(/\/$/, "")}/`).href;
}

function base64Url(buffer: Uint8Array) {
  return Buffer.from(buffer).toString("base64url");
}

function configurationResponse(error: unknown) {
  if (error instanceof ConfigurationError) {
    return data(error.message, { status: 503 });
  }
  throw error;
}

export async function startGithubAuthorization(request: Request) {
  try {
    const config = githubConfiguration(request);
    const state = base64Url(randomBytes(32));
    const codeVerifier = base64Url(randomBytes(48));
    const codeChallenge = base64Url(createHash("sha256").update(codeVerifier).digest());
    const session = { ...readSession(request), oauth: { state, codeVerifier } };
    const authorizeUrl = new URL(config.authorizeUrl);
    authorizeUrl.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.callbackUrl,
      scope: "repo read:org",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    }).toString();
    return redirect(authorizeUrl.href, {
      headers: { "Set-Cookie": createSessionCookie(request, session) },
    });
  } catch (error) {
    return configurationResponse(error);
  }
}

function safeStateEquals(expected: string, actual: string) {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return (
    expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

export async function finishGithubAuthorization(request: Request) {
  try {
    readSecret();
  } catch (error) {
    return configurationResponse(error);
  }
  const url = new URL(request.url);
  const session = readSession(request);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauth = session.oauth;
  if (!code || !state || !oauth || !safeStateEquals(oauth.state, state)) {
    const nextSession = { ...session, oauth: undefined };
    return data("The GitHub authorization request was invalid or expired.", {
      status: 400,
      headers: { "Set-Cookie": createSessionCookie(request, nextSession) },
    });
  }

  try {
    const config = githubConfiguration(request);
    const tokenResponse = await fetch(config.tokenUrl, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: config.callbackUrl,
        code_verifier: oauth.codeVerifier,
      }),
    });
    const tokenResult = z
      .object({
        access_token: z.string().min(1).optional(),
        token_type: z.string().optional(),
        error: z.string().optional(),
      })
      .parse(await tokenResponse.json());
    if (!tokenResponse.ok || !tokenResult.access_token) {
      return data("GitHub did not complete authorization. Please try connecting again.", {
        status: 502,
        headers: {
          "Set-Cookie": createSessionCookie(request, { ...session, oauth: undefined }),
        },
      });
    }

    return redirect("/", {
      headers: {
        "Set-Cookie": createSessionCookie(request, {
          ...session,
          oauth: undefined,
          github: {
            accessToken: tokenResult.access_token,
            tokenType: tokenResult.token_type ?? "bearer",
          },
          selectedRepository: undefined,
        }),
      },
    });
  } catch (error) {
    if (error instanceof ConfigurationError) return configurationResponse(error);
    return data("GitHub authorization could not be completed.", {
      status: 502,
      headers: {
        "Set-Cookie": createSessionCookie(request, { ...session, oauth: undefined }),
      },
    });
  }
}

async function githubRequest(accessToken: string, tokenType: string, path: string) {
  let response: Response;
  try {
    response = await fetch(githubApiUrl(path), {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `${tokenType} ${accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
  } catch {
    throw new GithubAccessError("unavailable", "GitHub is currently unavailable.");
  }

  if (response.status === 401) {
    throw new GithubAccessError("not_connected", "The GitHub connection is no longer valid.");
  }
  if (response.status === 404) {
    throw new GithubAccessError("access_revoked", "Repository access is no longer available.");
  }
  if (!response.ok) {
    throw new GithubAccessError("unavailable", "GitHub could not complete the request.");
  }
  return response;
}

export async function listAuthorizedRepositories(session: UserSession): Promise<Repository[]> {
  if (!session.github) {
    throw new GithubAccessError("not_connected", "Connect GitHub before selecting a repository.");
  }

  const repositories: Repository[] = [];
  for (let page = 1; ; page += 1) {
    const response = await githubRequest(
      session.github.accessToken,
      session.github.tokenType,
      `/user/repos?per_page=100&page=${page}&affiliation=owner,collaborator,organization_member`,
    );
    const parsed = z.array(githubRepositorySchema).safeParse(await response.json());
    if (!parsed.success) {
      throw new GithubAccessError("unavailable", "GitHub returned an unexpected response.");
    }
    repositories.push(...parsed.data.map(toRepository));
    if (parsed.data.length < 100) return repositories;
    if (page >= 1000) {
      throw new GithubAccessError("unavailable", "GitHub returned too many repository pages.");
    }
  }
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    throw new Response("The request origin is not allowed.", { status: 403 });
  }
}

export async function loadRepositoryState(request: Request): Promise<{
  connected: boolean;
  data: RepositoryListResponse;
  message?: string;
  sessionCookie?: string;
}> {
  const session = readSession(request);
  if (!session.github) {
    return {
      connected: false,
      data: { repositories: [], selectedRepository: null },
      message: "Connect GitHub to choose a repository.",
    };
  }

  try {
    const repositories = await listAuthorizedRepositories(session);
    const selectedRepository =
      repositories.find((repository) => repository.id === session.selectedRepository?.id) ?? null;
    if (session.selectedRepository && !selectedRepository) {
      return {
        connected: true,
        data: { repositories, selectedRepository: null },
        message: "The selected repository is no longer available.",
        sessionCookie: createSessionCookie(request, {
          ...session,
          selectedRepository: undefined,
        }),
      };
    }
    const selectionChanged =
      selectedRepository &&
      JSON.stringify(selectedRepository) !== JSON.stringify(session.selectedRepository);
    return {
      connected: true,
      data: { repositories, selectedRepository },
      sessionCookie: selectionChanged
        ? createSessionCookie(request, { ...session, selectedRepository })
        : undefined,
    };
  } catch (error) {
    if (error instanceof GithubAccessError && error.kind !== "unavailable") {
      return {
        connected: false,
        data: { repositories: [], selectedRepository: null },
        message: error.message,
        sessionCookie: clearSessionCookie(request),
      };
    }
    throw error;
  }
}

export async function selectRepository(request: Request) {
  assertSameOrigin(request);
  const form = await request.formData();
  const parsed = repositorySelectionSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    throw new Response("Select a repository from the authorized list.", { status: 422 });
  }

  const session = readSession(request);
  const repositories = await listAuthorizedRepositories(session);
  const repository = repositories.find((item) => item.id === parsed.data.repositoryId);
  if (!repository) {
    throw new Response("That repository is not available to this GitHub connection.", {
      status: 403,
    });
  }

  return {
    headers: {
      "Set-Cookie": createSessionCookie(request, { ...session, selectedRepository: repository }),
    },
  };
}

export function disconnectGithub(request: Request) {
  assertSameOrigin(request);
  const session = readSession(request);
  return {
    headers: {
      "Set-Cookie": createSessionCookie(request, {
        ...session,
        github: undefined,
        selectedRepository: undefined,
      }),
    },
  };
}

export async function requireSelectedRepository(session: UserSession): Promise<Repository> {
  if (!session.github) {
    throw new GithubAccessError("not_connected", "Connect GitHub before planning.");
  }
  if (!session.selectedRepository) {
    throw new GithubAccessError("repository_required", "Select an authorized repository first.");
  }

  const repository = session.selectedRepository;
  const response = await githubRequest(
    session.github.accessToken,
    session.github.tokenType,
    `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`,
  );
  const parsed = githubRepositorySchema.safeParse(await response.json());
  if (!parsed.success || parsed.data.id !== repository.id) {
    throw new GithubAccessError(
      "access_revoked",
      "The selected repository is no longer available.",
    );
  }
  return toRepository(parsed.data);
}
