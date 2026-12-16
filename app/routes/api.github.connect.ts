import { authErrorResponse, startGitHubOAuth } from "~/features/auth/github-oauth.server";

export function loader({ request }: { request: Request }) {
  try {
    return startGitHubOAuth(request);
  } catch (error) {
    return authErrorResponse(error);
  }
}
