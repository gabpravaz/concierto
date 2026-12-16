import {
  GithubAccessError,
  loadRepositoryState,
  selectRepository,
} from "~/features/github/github.server";

export async function loader({ request }: { request: Request }) {
  try {
    const state = await loadRepositoryState(request);
    return Response.json(state.data, {
      headers: state.sessionCookie ? { "Set-Cookie": state.sessionCookie } : undefined,
    });
  } catch (error) {
    if (error instanceof GithubAccessError) {
      return Response.json(
        { error: error.message },
        { status: error.kind === "not_connected" ? 401 : 502 },
      );
    }
    throw error;
  }
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return new Response("Method not allowed.", {
      status: 405,
      headers: { Allow: "POST" },
    });
  }
  try {
    const result = await selectRepository(request);
    return Response.json({ selected: true }, { headers: result.headers });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof GithubAccessError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }
}
