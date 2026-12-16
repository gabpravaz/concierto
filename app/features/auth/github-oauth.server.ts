import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

const SESSION_COOKIE = "__Host-concierto-session";
const OAUTH_COOKIE = "__Host-concierto-oauth";
const OAUTH_COOKIE_MAX_AGE = 10 * 60;
const SESSION_MAX_AGE = 7 * 24 * 60 * 60;
const DEFAULT_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const DEFAULT_TOKEN_URL = "https://github.com/login/oauth/access_token";
const DEFAULT_API_URL = "https://api.github.com";
const revokedSessions = new Map<string, number>();

const statePayloadSchema = z.object({
  state: z.string().min(32),
  verifier: z.string().min(43).max(128),
});

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().optional(),
  scope: z.string().optional(),
  expires_in: z.number().int().positive().optional(),
  refresh_token: z.string().min(1).optional(),
  refresh_token_expires_in: z.number().int().positive().optional(),
});

const sessionPayloadSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.string().optional(),
  scope: z.string().optional(),
  refreshToken: z.string().min(1).optional(),
  refreshTokenExpiresAt: z.number().int().positive().optional(),
  expiresAt: z.number().int().positive(),
});

type StatePayload = z.infer<typeof statePayloadSchema>;
type SessionPayload = z.infer<typeof sessionPayloadSchema>;

export type GitHubConnection = {
  connected: boolean;
  expiresAt?: string;
};

export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigurationError";
  }
}

type OAuthConfiguration = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  sessionSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  apiUrl: string;
};

function readSessionSecret(environment: NodeJS.ProcessEnv): string {
  const secret = environment.AUTH_SESSION_SECRET?.trim();
  if (!secret) {
    throw new AuthConfigurationError(
      "Missing AUTH_SESSION_SECRET. Set it to a random server-only value of at least 32 characters.",
    );
  }
  if (Buffer.byteLength(secret) < 32) {
    throw new AuthConfigurationError(
      "AUTH_SESSION_SECRET is too short. Use a random server-only value of at least 32 characters.",
    );
  }
  return secret;
}

function isLoopbackHostname(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function validUrl(value: string, name: string, allowLoopbackHttp = false): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AuthConfigurationError(`${name} must be an absolute HTTPS URL.`);
  }
  const allowsHttp =
    allowLoopbackHttp && url.protocol === "http:" && isLoopbackHostname(url.hostname);
  if ((url.protocol !== "https:" && !allowsHttp) || url.username || url.hash) {
    throw new AuthConfigurationError(
      `${name} must be an absolute HTTPS URL without credentials or fragments.${
        allowLoopbackHttp ? " HTTP is allowed only for localhost callbacks." : ""
      }`,
    );
  }
  return url.toString();
}

export function readGitHubOAuthConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
): OAuthConfiguration {
  const clientId = environment.GITHUB_CLIENT_ID?.trim();
  const clientSecret = environment.GITHUB_CLIENT_SECRET?.trim();
  const callbackUrl = environment.GITHUB_OAUTH_CALLBACK_URL?.trim();
  const missing = [
    !clientId && "GITHUB_CLIENT_ID",
    !clientSecret && "GITHUB_CLIENT_SECRET",
    !callbackUrl && "GITHUB_OAUTH_CALLBACK_URL",
  ].filter(Boolean);

  if (missing.length > 0) {
    throw new AuthConfigurationError(
      `Missing GitHub OAuth configuration: ${missing.join(", ")}. Set these variables on the server.`,
    );
  }

  return {
    clientId: clientId as string,
    clientSecret: clientSecret as string,
    callbackUrl: validUrl(callbackUrl as string, "GITHUB_OAUTH_CALLBACK_URL", true),
    sessionSecret: readSessionSecret(environment),
    authorizeUrl: validUrl(
      environment.GITHUB_OAUTH_AUTHORIZE_URL?.trim() || DEFAULT_AUTHORIZE_URL,
      "GITHUB_OAUTH_AUTHORIZE_URL",
    ),
    tokenUrl: validUrl(
      environment.GITHUB_OAUTH_TOKEN_URL?.trim() || DEFAULT_TOKEN_URL,
      "GITHUB_OAUTH_TOKEN_URL",
    ),
    apiUrl: validUrl(environment.GITHUB_API_URL?.trim() || DEFAULT_API_URL, "GITHUB_API_URL"),
  };
}

function encryptionKey(secret: string) {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret),
      Buffer.from("concierto-oauth-cookie-v1"),
      Buffer.from("aes-256-gcm"),
      32,
    ),
  );
}

function encrypt(payload: unknown, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

function decrypt(value: string, secret: string): unknown {
  const parts = value.split(".");
  if (parts.length !== 3) throw new Error("Invalid encrypted value.");
  const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

function parseCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of header?.split(";") ?? []) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name) cookies.set(name, value);
  }
  return cookies;
}

function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function expiredCookie(name: string): string {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

function appendCookie(response: Response, value: string) {
  response.headers.append("Set-Cookie", value);
  return response;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function oauthError(status: number, code: string, message: string) {
  return json({ type: "error", error: { code, message } }, status);
}

export function authErrorResponse(error: unknown): Response {
  if (error instanceof AuthConfigurationError) {
    return oauthError(503, "server_configuration", error.message);
  }
  return oauthError(500, "internal", "The GitHub connection could not be completed.");
}

function readSession(request: Request, secret: string): SessionPayload | null {
  const value = parseCookies(request.headers.get("cookie")).get(SESSION_COOKIE);
  if (!value || revokedSessions.has(valueDigest(value))) return null;

  try {
    const session = sessionPayloadSchema.parse(decrypt(value, secret));
    return session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

function valueDigest(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

function markSessionRevoked(value: string) {
  const now = Date.now();
  for (const [digest, expiresAt] of revokedSessions) {
    if (expiresAt <= now) revokedSessions.delete(digest);
  }
  revokedSessions.set(valueDigest(value), now + SESSION_MAX_AGE * 1000);
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function startGitHubOAuth(
  request: Request,
  environment: NodeJS.ProcessEnv = process.env,
): Response {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return oauthError(405, "method_not_allowed", "GitHub OAuth must be started with GET.");
  }

  const config = readGitHubOAuthConfiguration(environment);
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorizeUrl = new URL(config.authorizeUrl);
  authorizeUrl.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callbackUrl,
    scope: "repo read:user",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  const response = new Response(null, {
    status: 302,
    headers: { Location: authorizeUrl.toString(), "Cache-Control": "no-store" },
  });
  return appendCookie(
    response,
    cookie(
      OAUTH_COOKIE,
      encrypt({ state, verifier } satisfies StatePayload, config.sessionSecret),
      OAUTH_COOKIE_MAX_AGE,
    ),
  );
}

export async function completeGitHubOAuth(
  request: Request,
  environment: NodeJS.ProcessEnv = process.env,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const response = oauthError(
      405,
      "method_not_allowed",
      "The GitHub OAuth callback must use GET.",
    );
    return appendCookie(response, expiredCookie(OAUTH_COOKIE));
  }

  try {
    const config = readGitHubOAuthConfiguration(environment);
    const callback = new URL(request.url);
    const state = callback.searchParams.get("state");
    const code = callback.searchParams.get("code");
    const providerError = callback.searchParams.get("error");
    const encryptedState = parseCookies(request.headers.get("cookie")).get(OAUTH_COOKIE);

    let savedState: StatePayload;
    try {
      if (!encryptedState) throw new Error("Missing OAuth cookie.");
      savedState = statePayloadSchema.parse(decrypt(encryptedState, config.sessionSecret));
    } catch {
      return appendCookie(
        oauthError(400, "invalid_oauth_state", "The OAuth attempt is missing or invalid."),
        expiredCookie(OAUTH_COOKIE),
      );
    }

    if (!state || !safeEqual(state, savedState.state)) {
      return appendCookie(
        oauthError(400, "invalid_oauth_state", "The OAuth state did not match this browser."),
        expiredCookie(OAUTH_COOKIE),
      );
    }
    if (providerError || !code) {
      return appendCookie(
        oauthError(400, "oauth_denied", "GitHub did not authorize the connection."),
        expiredCookie(OAUTH_COOKIE),
      );
    }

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
        code_verifier: savedState.verifier,
      }),
    });
    if (!tokenResponse.ok) {
      return appendCookie(
        oauthError(502, "oauth_exchange_failed", "GitHub could not complete the token exchange."),
        expiredCookie(OAUTH_COOKIE),
      );
    }

    const parsedToken = tokenResponseSchema.safeParse(await tokenResponse.json());
    if (!parsedToken.success) {
      return appendCookie(
        oauthError(502, "oauth_exchange_failed", "GitHub returned an invalid OAuth response."),
        expiredCookie(OAUTH_COOKIE),
      );
    }

    const now = Date.now();
    const session: SessionPayload = {
      accessToken: parsedToken.data.access_token,
      tokenType: parsedToken.data.token_type,
      scope: parsedToken.data.scope,
      refreshToken: parsedToken.data.refresh_token,
      refreshTokenExpiresAt: parsedToken.data.refresh_token_expires_in
        ? now + parsedToken.data.refresh_token_expires_in * 1000
        : undefined,
      expiresAt:
        now + Math.min(parsedToken.data.expires_in ?? SESSION_MAX_AGE, SESSION_MAX_AGE) * 1000,
    };
    const response = appendCookie(
      new Response(null, {
        status: 302,
        headers: { Location: new URL("/", request.url).toString(), "Cache-Control": "no-store" },
      }),
      cookie(SESSION_COOKIE, encrypt(session, config.sessionSecret), SESSION_MAX_AGE),
    );
    return appendCookie(response, expiredCookie(OAUTH_COOKIE));
  } catch (error) {
    return appendCookie(authErrorResponse(error), expiredCookie(OAUTH_COOKIE));
  }
}

export function getGitHubConnection(
  request: Request,
  environment: NodeJS.ProcessEnv = process.env,
): Response {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return oauthError(405, "method_not_allowed", "GitHub connection state must be read with GET.");
  }

  const secret = readSessionSecret(environment);
  const session = readSession(request, secret);
  return json({
    connected: session !== null,
    ...(session ? { expiresAt: new Date(session.expiresAt).toISOString() } : {}),
  } satisfies GitHubConnection);
}

function requestIsCrossSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) return true;
    } catch {
      return true;
    }
  }
  return request.headers.get("sec-fetch-site") === "cross-site";
}

export async function disconnectGitHub(
  request: Request,
  environment: NodeJS.ProcessEnv = process.env,
): Promise<Response> {
  if (request.method !== "POST") {
    return oauthError(405, "method_not_allowed", "GitHub disconnection must use POST.");
  }
  if (requestIsCrossSite(request)) {
    return oauthError(403, "cross_site_request", "Cross-site disconnect requests are not allowed.");
  }

  const sessionCookie = parseCookies(request.headers.get("cookie")).get(SESSION_COOKIE);
  if (!sessionCookie) {
    const response = json({ connected: false });
    appendCookie(response, expiredCookie(SESSION_COOKIE));
    appendCookie(response, expiredCookie(OAUTH_COOKIE));
    return response;
  }

  let response: Response;
  let clearSession = false;
  try {
    const config = readGitHubOAuthConfiguration(environment);
    const session = readSession(request, config.sessionSecret);
    if (!session) {
      response = json({ connected: false });
      clearSession = true;
    } else {
      const revokeResponse = await fetch(
        `${config.apiUrl.replace(/\/$/, "")}/applications/${encodeURIComponent(config.clientId)}/token`,
        {
          method: "DELETE",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
            "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
          body: JSON.stringify({ access_token: session.accessToken }),
        },
      );
      if (revokeResponse.ok) {
        markSessionRevoked(sessionCookie);
        clearSession = true;
        response = json({ connected: false });
      } else {
        response = oauthError(
          502,
          "disconnect_failed",
          "GitHub could not revoke the access token. The session remains connected so you can retry.",
        );
      }
    }
  } catch (error) {
    response = authErrorResponse(error);
  }

  if (clearSession) appendCookie(response, expiredCookie(SESSION_COOKIE));
  appendCookie(response, expiredCookie(OAUTH_COOKIE));
  return response;
}
