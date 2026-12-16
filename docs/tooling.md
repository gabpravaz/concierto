# Tooling decisions

## Immediate defaults

| Tool               | Status    | Use                                                     |
| ------------------ | --------- | ------------------------------------------------------- |
| Biome              | Installed | Formatting, linting, import organization, and CI checks |
| Mantine core/hooks | Installed | Default UI primitives and supported hooks               |
| TypeScript         | Installed | Static typing and React Router type generation          |

Biome is the single formatter and linter. Do not add ESLint, Prettier, Stylelint, or a parallel
import-sorting tool unless a documented capability gap is accepted. Configure the editor's Biome
extension to format on save, or run:

```sh
npm run check
npm run format
npm run lint
npm run format:check
```

Reference: [Biome configuration](https://biomejs.dev/guides/configure-biome/). `npm run check` is
the default pre-submit command; the narrower scripts are for focused iteration and CI reporting.
The repository configuration is authoritative over editor defaults.

## Recommended additions, installed when needed

| Tool                  | Add when                                                                                | Decision                                                                      |
| --------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Vitest                | Unit or route-level behavior needs executable tests                                     | Immediate test runner for the first tested behavior                           |
| React Testing Library | A component must be verified through user-visible behavior                              | Pair with Vitest; prefer role/label queries                                   |
| Playwright            | A workflow needs browser, cross-viewport, or accessibility-critical end-to-end coverage | Keep a small smoke suite rather than duplicating unit tests                   |
| Zod                   | Untrusted form, route, environment, or API data needs a runtime boundary                | Parse at the boundary and derive static types from the schema                 |
| `@tabler/icons-react` | A UI needs a new icon                                                                   | Use for consistent Mantine-friendly SVG icons; do not add another icon family |
| Lefthook              | The team needs reproducible local pre-commit enforcement                                | Optional; checks must be deterministic and remain available in CI             |

These tools are recommendations, not speculative dependencies. Add a package in the change that
introduces a concrete requirement, document its script/configuration, and pin the relevant lockfile.
Do not introduce a test runner, schema library, icon library, or hook framework "just in case."
