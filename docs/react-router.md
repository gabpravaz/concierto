# React Router conventions

Reference: [React Router framework guide](https://reactrouter.com/start/framework).

## Routes and features

- Declare framework routes in `app/routes.ts`; keep route modules under `app/routes/`.
- Name route files after the URL concept, not implementation details. Keep each route module's
  exports at its top level so React Router can discover them.
- Keep shared UI in `app/components/`. Put feature-specific logic, schemas, and reusable UI together
  in `app/features/<feature>/` when a route is not the only consumer.
- Prefer relative navigation, `<Link>`, and `<Form>` over imperative navigation or handwritten
  requests when React Router provides the behavior.
- Treat loaders/actions as the default data boundary; use client state for transient UI state only.

## Server and client boundaries

- The server bundle can use `.server` modules. Browser-only code belongs in `.client` modules or
  client lifecycle code. Never import a server-only secret or API into a client module.
- Keep modules with cross-boundary imports deliberate. Separate shared pure code into an
  environment-neutral module.
- Read request-only state through the loader/action arguments. Do not use global mutable request
  state.
- Validate inputs before using them; return a useful response for expected validation failures.

## Loaders and actions

- A loader reads data for GET rendering. An action handles mutations for non-GET submissions. Use
  redirect-after-success for conventional form workflows.
- Export generated route types and use them for loader/action/component arguments. Avoid parallel
  handwritten URL or return-data types.
- Use stable keys, parallel independent work, and selective revalidation. Do not fetch in the
  component when a loader can make the data server-renderable.
- Return data that the client is allowed to receive. Serialize only the required fields.
- Let a form work without JavaScript. Add pending states and optimistic behavior only as progressive
  enhancement around that baseline.

## Metadata and errors

- Export `meta` from routes that need a title or route-specific metadata. Keep titles useful and
  descriptions accurate; avoid duplicated metadata across unrelated routes.
- Use route `ErrorBoundary` exports to handle expected failures close to the route. Throw typed
  responses for expected statuses; reserve unexpected-error stacks and diagnostics for development.
- Preserve `root.tsx` as the application document shell, global providers, and final error boundary.
  Do not place feature state there.
- A boundary must be useful without JavaScript and must not reveal stack traces, secrets, or raw
  backend errors in production.
