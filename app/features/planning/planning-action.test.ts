import { afterEach, describe, expect, it, vi } from "vitest";
import { loader } from "../../routes/api.planning";
import { planningResponseSchema } from "./contract";
import {
  type AuthorizedPlanningContext,
  PlanningFailure,
  type PlanningModel,
  parsePlanningModelOutput,
  planningSessionOptions,
} from "./copilot-planner.server";
import { createPlanningHandler } from "./planning.server";
import { resolvePlanningContext } from "./planning-context.server";

const context: AuthorizedPlanningContext = {
  githubToken: "user-token",
  repository: {
    owner: "gabpravaz",
    name: "concierto",
    defaultBranch: "main",
  },
};
const authorizationHeader = ["Bearer", context.githubToken].join(" ");

afterEach(() => {
  vi.unstubAllGlobals();
});

const appResult = {
  isAppRequest: true as const,
  reason: "The request describes a new application.",
  summary: "Build a garden coordination app.",
  issues: [
    {
      title: "Implement shared garden coordination",
      summary: "Create the smallest workflow for coordinating shared gardens.",
      acceptanceCriteria: ["A neighborhood group can coordinate a garden."],
      labels: ["planning" as const, "implementation" as const],
      dependencies: [],
    },
  ],
};

function planningAction(plan: PlanningModel) {
  return createPlanningHandler({
    resolveContext: async () => context,
    plan,
  });
}

describe("POST /api/planning", () => {
  it("returns proposed issues for a valid app request", async () => {
    const response = await planningAction(async () => appResult)(
      new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idea: "Build a web app that helps neighborhood groups coordinate shared gardens.",
        }),
      }),
    );

    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(payload.type).toBe("success");
    if (payload.type !== "success") throw new Error("Expected a success payload.");
    expect(payload.result.isAppRequest).toBe(true);
    expect(payload.result.issues).toHaveLength(1);
    expect(payload.result.issues[0]).toMatchObject({
      acceptanceCriteria: expect.any(Array),
      labels: expect.any(Array),
      dependencies: [],
    });
  });

  it("returns a typed transport error for unsupported methods", async () => {
    const response = await loader({
      request: new Request("http://localhost/api/planning"),
    });
    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(405);
    expect(payload).toMatchObject({
      type: "error",
      error: { kind: "transport", code: "method_not_allowed" },
    });
  });

  it("returns typed field errors for malformed request data", async () => {
    const response = await planningAction(async () => appResult)(
      new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: "" }),
      }),
    );
    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(422);
    expect(payload.type).toBe("error");
    if (payload.type !== "error") throw new Error("Expected an error payload.");
    expect(payload.error.kind).toBe("validation");
    if (payload.error.kind === "validation") {
      expect(payload.error.fieldErrors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ["idea"],
            message: expect.any(String),
          }),
        ]),
      );
    }
  });

  it("distinguishes an unreadable body as a transport error", async () => {
    const response = await planningAction(async () => appResult)(
      new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"idea":',
      }),
    );
    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(400);
    expect(payload).toMatchObject({
      type: "error",
      error: { kind: "transport", code: "invalid_body" },
    });
  });

  it("explains non-app requests without proposing issues", async () => {
    const form = new URLSearchParams({
      idea: "Explain the difference between a comet and an asteroid.",
    });
    const response = await planningAction(async () => ({
      isAppRequest: false,
      reason: "The text asks for an explanation rather than an application.",
      summary: "No GitHub issues were proposed.",
      issues: [],
    }))(
      new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      }),
    );
    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    if (payload.type !== "success") throw new Error("Expected a success payload.");
    expect(payload.result).toMatchObject({
      isAppRequest: false,
      issues: [],
      reason: expect.any(String),
      summary: expect.stringContaining("No GitHub issues"),
    });
  });

  it.each([
    ["model", 502],
    ["policy", 403],
    ["quota", 429],
    ["timeout", 504],
  ] as const)("surfaces %s failures with a typed planner error", async (code, status) => {
    const response = await planningAction(async () => {
      throw new PlanningFailure(code, "Planning failed.");
    })(
      new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: "Build an application for organizing local events." }),
      }),
    );
    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(status);
    expect(payload).toMatchObject({
      type: "error",
      error: { kind: "planner", code },
    });
  });
});

describe("Copilot planning adapter", () => {
  it("creates an empty session with no model-facing tools", () => {
    const options = planningSessionOptions("/tmp/concierto-session", context);

    expect(options.tools).toMatchObject({
      availableTools: [],
      excludedTools: ["*"],
      definitions: [],
    });
    expect(options.agents?.includedBuiltinAgents).toEqual([]);
    expect(options.skills?.enabled).toBe(false);
    expect(options.git?.enableHostGitOperations).toBe(false);
    expect(options.github).toMatchObject({
      token: "user-token",
      telemetryEnabled: false,
    });
  });

  describe("authorized planning context", () => {
    it("requires a per-user credential and a selected repository", async () => {
      await expect(
        resolvePlanningContext(
          new Request("http://localhost/api/planning", {
            method: "POST",
          }),
        ),
      ).rejects.toMatchObject({ code: "authentication" });

      await expect(
        resolvePlanningContext(
          new Request("http://localhost/api/planning", {
            method: "POST",
            headers: { Authorization: authorizationHeader },
          }),
        ),
      ).rejects.toMatchObject({ code: "authorization" });
    });

    it("revalidates the selected repository with the user's credential", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        Response.json({
          owner: { login: "gabpravaz" },
          name: "concierto",
          default_branch: "main",
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const resolved = await resolvePlanningContext(
        new Request("http://localhost/api/planning", {
          method: "POST",
          headers: {
            Authorization: authorizationHeader,
            "X-Concierto-Repository": "gabpravaz/concierto",
          },
        }),
      );

      expect(resolved).toEqual(context);
      expect(fetchMock).toHaveBeenCalledWith(
        "https://api.github.com/repos/gabpravaz/concierto",
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: authorizationHeader,
          }),
        }),
      );
    });
  });

  it("rejects malformed and excessive model output", () => {
    expect(() => parsePlanningModelOutput("{not json")).toThrowError(
      expect.objectContaining({ code: "invalid_output" }),
    );
    expect(() =>
      parsePlanningModelOutput(JSON.stringify({ ...appResult, summary: "x".repeat(100) }), 50),
    ).toThrowError(expect.objectContaining({ code: "output_too_large" }));
  });

  it("sanitizes bounded model strings and rejects extra fields", () => {
    const parsed = parsePlanningModelOutput(
      JSON.stringify({
        ...appResult,
        reason: "  The request describes\u0000 a new application. ",
      }),
    );
    expect(parsed.reason).toBe("The request describes a new application.");

    expect(() =>
      parsePlanningModelOutput(JSON.stringify({ ...appResult, createIssue: true })),
    ).toThrowError(expect.objectContaining({ code: "invalid_output" }));
  });
});
