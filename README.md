# concierto

Not an orchestrator, a concert

## Development

Requires Node.js 22.22 or newer.

Run `npm install` once, then `npm run dev`.

## GitHub OAuth

Configure these variables in the server environment, never as `VITE_*` variables:

- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`: the OAuth credentials from the GitHub App.
- `GITHUB_OAUTH_CALLBACK_URL`: the absolute callback URL, ending in `/api/github/callback`.
- `AUTH_SESSION_SECRET`: a random value of at least 32 characters used to encrypt server session
  cookies.

The browser-facing endpoints are `GET /api/github/connect`, `GET /api/github/callback`,
`GET /api/github/connection`, and `POST /api/github/disconnect`. OAuth state and the PKCE verifier
are retained in a short-lived encrypted cookie. Access and refresh tokens are exchanged on the
server and persisted only in an encrypted, HTTP-only session cookie. Disconnect also clears pending
OAuth state.

Use these checks before submitting a change:

- `npm run check` for Biome linting, formatting, and import checks.
- `npm run format` to apply Biome formatting.
- `npm run typecheck` to generate React Router types and check TypeScript.
- `npm run build` to create a production build.

Run `npm start` to serve the production build. See [`docs/AGENTS.md`](docs/AGENTS.md) for the
project engineering rules and toolchain decisions.
