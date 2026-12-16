import { planFromRequest } from "~/features/planning/planning.server";

export function loader({ request }: { request: Request }) {
  return planFromRequest(request);
}

export function action({ request }: { request: Request }) {
  return planFromRequest(request);
}
