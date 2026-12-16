import { completeGitHubOAuth } from "~/features/auth/github-oauth.server";

export function loader({ request }: { request: Request }) {
  return completeGitHubOAuth(request);
}
