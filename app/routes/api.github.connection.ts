import { authErrorResponse, getGitHubConnection } from "~/features/auth/github-oauth.server";

export function loader({ request }: { request: Request }) {
  try {
    return getGitHubConnection(request);
  } catch (error) {
    return authErrorResponse(error);
  }
}
