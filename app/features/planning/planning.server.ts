import type { ZodIssue } from "zod";
import {
  clearSessionCookie,
  createSessionCookie,
  GithubAccessError,
  readSession,
  requireSelectedRepository,
} from "~/features/github/github.server";
import {
  type PlanningRequest,
  type PlanningResponse,
  type PlanningResult,
  type PlanningTransportError,
  type PlanningValidationError,
  planningIssueLabels,
  planningRequestSchema,
} from "./contract";

export type ParsedPlanningRequest =
  { ok: true; data: PlanningRequest } | { ok: false; response: PlanningResponse; status: number };

const appIntentPattern =
  /\b(?:app|application|web ?site|web app|mobile app|dashboard|platform|product)\b/i;
const nonAppRequestPattern =
  /^(?:what|who|when|where|why|how|explain|tell me|translate|summarize)\b/i;

function jsonResponse(response: PlanningResponse, status: number, headers: HeadersInit = {}) {
  return Response.json(response, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

function validationError(issues: ZodIssue[]): PlanningValidationError {
  return {
    kind: "validation",
    message: "The planning request is invalid.",
    fieldErrors: issues.map((issue) => ({
      path: issue.path.map((segment) => (typeof segment === "number" ? segment : String(segment))),
      message: issue.message,
    })),
  };
}

function transportError(status: number, code: PlanningTransportError["code"], message: string) {
  return {
    response: {
      type: "error",
      error: { kind: "transport", code, message },
    } satisfies PlanningResponse,
    status,
  };
}

export async function parsePlanningRequest(request: Request): Promise<ParsedPlanningRequest> {
  if (request.method !== "POST") {
    return {
      ok: false,
      ...transportError(405, "method_not_allowed", "Planning submissions must use POST."),
    };
  }

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  let body: unknown;

  try {
    if (contentType === "application/json" || contentType?.endsWith("+json")) {
      body = await request.json();
    } else if (
      contentType === "application/x-www-form-urlencoded" ||
      contentType === "multipart/form-data"
    ) {
      body = Object.fromEntries(await request.formData());
    } else {
      return {
        ok: false,
        ...transportError(
          415,
          "unsupported_content_type",
          "Use JSON or form-data for the request body.",
        ),
      };
    }
  } catch {
    return {
      ok: false,
      ...transportError(400, "invalid_body", "The request body could not be read."),
    };
  }

  const parsed = planningRequestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: {
        type: "error",
        error: validationError(parsed.error.issues),
      },
      status: 422,
    };
  }

  return { ok: true, data: parsed.data };
}

export function createPlanningResult({ idea }: PlanningRequest): PlanningResult {
  const isAppRequest = appIntentPattern.test(idea) && !nonAppRequestPattern.test(idea);

  if (!isAppRequest) {
    const reason =
      "The text does not describe an application to build; it reads as a question, reference, or other non-product request.";
    return {
      isAppRequest: false,
      reason,
      summary: `${reason} No GitHub issues were proposed.`,
      issues: [],
    };
  }

  const summary = `Plan the proposed application: ${idea}`;
  const scopeTitle = "Define the product scope and user journey";
  const workflowTitle = "Implement the core application workflow";

  return {
    isAppRequest: true,
    reason: "The request explicitly describes building an application or product.",
    summary,
    issues: [
      {
        title: scopeTitle,
        summary: `Turn "${idea}" into a prioritized scope with primary users, workflows, and constraints.`,
        acceptanceCriteria: [
          "The primary user and problem are documented.",
          "The smallest valuable end-to-end workflow is defined.",
          "Out-of-scope items and product assumptions are recorded.",
        ],
        labels: [planningIssueLabels[0], planningIssueLabels[1]],
        dependencies: [],
      },
      {
        title: workflowTitle,
        summary: "Build the smallest end-to-end version of the planned product workflow.",
        acceptanceCriteria: [
          "A user can complete the primary workflow end to end.",
          "Loading, empty, and error states are represented.",
          "Implementation behavior matches the agreed product scope.",
        ],
        labels: [planningIssueLabels[0], planningIssueLabels[2]],
        dependencies: [scopeTitle],
      },
      {
        title: "Add acceptance coverage and release safeguards",
        summary: "Verify the core workflow and define checks that prevent regressions.",
        acceptanceCriteria: [
          "Automated tests cover the primary success path and key failure paths.",
          "All acceptance criteria from the implementation issue are verified.",
          "A repeatable release verification procedure is documented.",
        ],
        labels: [planningIssueLabels[0], planningIssueLabels[3]],
        dependencies: [workflowTitle],
      },
    ],
  };
}

export async function planFromRequest(request: Request) {
  try {
    const parsed = await parsePlanningRequest(request);
    if (!parsed.ok) {
      return jsonResponse(parsed.response, parsed.status);
    }

    const session = readSession(request);
    let selectedRepository = session.selectedRepository;
    try {
      selectedRepository = await requireSelectedRepository(session);
    } catch (error) {
      if (error instanceof GithubAccessError) {
        const status =
          error.kind === "not_connected"
            ? 401
            : error.kind === "repository_required"
              ? 409
              : error.kind === "access_revoked"
                ? 403
                : 502;
        const code = (
          {
            not_connected: "github_not_connected",
            repository_required: "repository_required",
            access_revoked: "repository_access_revoked",
            unavailable: "github_unavailable",
          } as const
        )[error.kind];
        const cookie =
          error.kind === "not_connected"
            ? clearSessionCookie(request)
            : error.kind === "access_revoked"
              ? createSessionCookie(request, { ...session, selectedRepository: undefined })
              : undefined;
        return jsonResponse(
          {
            type: "error",
            error: { kind: "transport", code, message: error.message },
          },
          status,
          cookie ? { "Set-Cookie": cookie } : {},
        );
      }
      throw error;
    }

    const selectedRepositoryCookie =
      selectedRepository &&
      JSON.stringify(selectedRepository) !== JSON.stringify(session.selectedRepository)
        ? createSessionCookie(request, { ...session, selectedRepository })
        : undefined;
    return jsonResponse(
      {
        type: "success",
        result: createPlanningResult(parsed.data),
      },
      200,
      selectedRepositoryCookie ? { "Set-Cookie": selectedRepositoryCookie } : {},
    );
  } catch {
    return jsonResponse(
      {
        type: "error",
        error: {
          kind: "transport",
          code: "internal",
          message: "The planning request could not be completed.",
        },
      },
      500,
    );
  }
}
