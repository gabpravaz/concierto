# concierto

Not an orchestrator, a concert

## Development

Requires Node.js 22.22 or newer.

Run `npm install` once, then `npm run dev`.

Use these checks before submitting a change:

- `npm run check` for Biome linting, formatting, and import checks.
- `npm run format` to apply Biome formatting.
- `npm run typecheck` to generate React Router types and check TypeScript.
- `npm run build` to create a production build.

Run `npm start` to serve the production build. See [`docs/AGENTS.md`](docs/AGENTS.md) for the
project engineering rules and toolchain decisions.

## GitHub connection

Configure these server-side environment variables before using repository selection:

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `GITHUB_OAUTH_CALLBACK_URL` (the public URL ending in `/auth/github/callback`; inferred from
  the request during local development)
- `SESSION_SECRET` (a random value of at least 32 characters)

Never prefix these values with `VITE_`. GitHub access tokens and the selected repository are stored
in an authenticated, encrypted, HTTP-only session cookie. Disconnecting clears both credentials and
repository selection.
