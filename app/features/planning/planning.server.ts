import type { ZodIssue } from "zod";
import {
  type PlanningPlannerError,
  type PlanningRequest,
  type PlanningResponse,
  type PlanningTransportError,
  type PlanningValidationError,
  planningRequestSchema,
} from "./contract";
import { createCopilotPlanner, PlanningFailure } from "./copilot-planner.server";
import { resolvePlanningContext } from "./planning-context.server";

export type ParsedPlanningRequest =
  { ok: true; data: PlanningRequest } | { ok: false; response: PlanningResponse; status: number };

function jsonResponse(response: PlanningResponse, status: number) {
  return Response.json(response, {
    status,
    headers: { "Cache-Control": "no-store" },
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

export async function planFromRequest(request: Request) {
  return createPlanningHandler()(request);
}

export function createPlanningHandler({
  resolveContext = resolvePlanningContext,
  plan = createCopilotPlanner(),
}: {
  resolveContext?: typeof resolvePlanningContext;
  plan?: ReturnType<typeof createCopilotPlanner>;
} = {}) {
  return async (request: Request) => {
    try {
      const parsed = await parsePlanningRequest(request);
      if (!parsed.ok) {
        return jsonResponse(parsed.response, parsed.status);
      }

      const context = await resolveContext(request);
      return jsonResponse(
        {
          type: "success",
          result: await plan(parsed.data, context),
        },
        200,
      );
    } catch (error) {
      if (error instanceof PlanningFailure) {
        const statusByCode: Record<PlanningPlannerError["code"], number> = {
          authentication: 401,
          authorization: 403,
          model: 502,
          policy: 403,
          quota: 429,
          timeout: 504,
          invalid_output: 502,
          output_too_large: 502,
        };
        return jsonResponse(
          {
            type: "error",
            error: {
              kind: "planner",
              code: error.code,
              message: error.message,
            },
          },
          statusByCode[error.code],
        );
      }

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
  };
}
