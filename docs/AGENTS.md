# Agent instructions

These rules are project-specific. Read only the focused document relevant to the change:

- [React Router](react-router.md): routes, modules, data, boundaries, metadata, and SSR.
- [Mantine](mantine.md): UI composition, providers, theme, responsive behavior, and styling.
- [Quality](quality.md): tests, accessibility, performance, security, and documentation.
- [Tooling](tooling.md): installed defaults, optional tools, scripts, and dependency decisions.

## Project defaults

- This is a TypeScript, React 19, React Router framework-mode application with server rendering.
- Use npm and keep `package-lock.json` authoritative. Do not commit package-manager lockfiles for
  another package manager.
- Use Mantine for new UI and Biome for formatting and linting. Do not add another formatter or
  linter without a documented, demonstrated gap.
- Make the smallest complete change. Preserve progressive enhancement and existing behavior.
- Keep route modules focused on routing and composition. Move reusable behavior into a focused
  feature or component module when it is used outside one route.
- Do not redesign an existing screen as incidental work. A UI redesign needs its own scope.

## Validation

Run the narrowest relevant tests, then always run:

```sh
npm run check
npm run typecheck
npm run build
```

Do not report a change as complete if any required check fails. Fix the cause rather than disabling
the relevant rule.
