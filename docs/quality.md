# Quality expectations

## Testing

- Add the cheapest test that proves the requested behavior. Cover route loaders/actions, schemas,
  and state transitions directly; test components through observable user behavior.
- Use Vitest for unit and route-level tests and React Testing Library for component interaction once
  those areas exist. Do not assert implementation-only details or copy production logic into a test.
- Use Playwright only for valuable browser flows, such as a critical journey, SSR smoke path, or
  accessibility-critical interaction. Reuse no more browser setup than the scenario needs.
- Every bug fix gets a regression case when the existing test stack can exercise it. Keep test data
  local, deterministic, and free of secrets.

## Accessibility

- Start with semantic HTML. Every input needs a programmatic label, every interactive control must
  be keyboard operable, and controls must have visible focus.
- Meet WCAG AA contrast, communicate state in text or semantics rather than color alone, and include
  page-specific landmarks, headings, and accessible names.
- Respect reduced motion and reflow at narrow viewports. Test critical flows with keyboard input and
  a screen-reader-facing query (role/name), then use browser automation where it adds confidence.
- Do not hide a real focusable control to "fix" an accessible-name or layout issue.

## Performance

- Preserve SSR and useful no-JavaScript form navigation. Do not convert server-loaded data to
  client-only fetching for convenience.
- Load only the route and interaction code a feature needs. Prefer native or Mantine behavior to a
  large utility for a small effect, and measure before adding memoization or virtualization.
- Compress or resize images at the source, reserve image dimensions, and avoid cumulative layout
  shifts. Use long-lived cache headers only for immutable assets.

## Security

- Treat route params, request bodies, form fields, search params, environment variables, cookies,
  and upstream API responses as untrusted. Validate them at the boundary, preferably with Zod.
- Keep secrets server-only, never serialize them through loader data, and never log credentials,
  tokens, or sensitive payloads.
- Use React's escaping by default. Do not render unsanitized HTML. For persistent user content,
  choose an allowlisted sanitizer and document why.
- Use authorization on every protected server read and mutation; hiding UI is not authorization.
  Preserve CSRF/origin protections appropriate to the request and deployment boundary.

## Documentation

- Update the README or the focused `docs/` file when a change alters setup, architecture, commands,
  dependencies, or a documented convention.
- Prefer short task-oriented instructions and link to official references for evolving framework
  details. Document project decisions here; do not copy large upstream guides.
- Explain non-obvious security, data, or compatibility decisions near the behavior they govern.
  Avoid comments that repeat names or types.
