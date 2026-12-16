import { finishGithubAuthorization } from "~/features/github/github.server";

export function loader({ request }: { request: Request }) {
  return finishGithubAuthorization(request);
}
