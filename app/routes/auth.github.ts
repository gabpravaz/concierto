import { startGithubAuthorization } from "~/features/github/github.server";

export function loader({ request }: { request: Request }) {
  return startGithubAuthorization(request);
}
