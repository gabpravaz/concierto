import { disconnectGithub, readSession } from "~/features/github/github.server";

export function loader({ request }: { request: Request }) {
  return Response.json({ connected: Boolean(readSession(request).github) });
}

export function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return new Response("Method not allowed.", {
      status: 405,
      headers: { Allow: "POST" },
    });
  }
  try {
    const result = disconnectGithub(request);
    return new Response(null, { status: 204, headers: result.headers });
  } catch (error) {
    if (error instanceof Response) return error;
    throw error;
  }
}
