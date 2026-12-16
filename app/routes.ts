import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("api/planning", "routes/api.planning.ts"),
] satisfies RouteConfig;
