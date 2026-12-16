import { disconnectGitHub } from "~/features/auth/github-oauth.server";

export function action({ request }: { request: Request }) {
  return disconnectGitHub(request);
}
