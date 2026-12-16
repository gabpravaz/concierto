import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("api/planning", "routes/api.planning.ts"),
  route("api/github/connect", "routes/api.github.connect.ts"),
  route("api/github/callback", "routes/api.github.callback.ts"),
  route("api/github/disconnect", "routes/api.github.disconnect.ts"),
  route("api/github/connection", "routes/api.github.connection.ts"),
] satisfies RouteConfig;
