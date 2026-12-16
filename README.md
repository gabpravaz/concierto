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

## Planning API

`POST /api/planning` requires a `Bearer` token for the connected GitHub user and an
`X-Concierto-Repository: owner/name` header. The server revalidates the selected repository with
that token before starting Copilot. Planning uses `@microsoft/copilot-sdk` in an empty session with
no tools, custom instructions, Git operations, MCP servers, or persistent memory. It cannot create
issues or modify a repository. Set `COPILOT_PLANNING_MODEL` to pin a model available to the
authenticated user; otherwise the Copilot runtime selects an allowed model.
