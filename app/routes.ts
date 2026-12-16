import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("auth/github", "routes/auth.github.ts"),
  route("auth/github/callback", "routes/auth.github.callback.ts"),
  route("api/github/connection", "routes/api.github.connection.ts"),
  route("api/github/repositories", "routes/api.github.repositories.ts"),
  route("api/planning", "routes/api.planning.ts"),
] satisfies RouteConfig;
