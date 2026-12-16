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
