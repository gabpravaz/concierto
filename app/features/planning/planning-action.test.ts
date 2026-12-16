import { describe, expect, it } from "vitest";
import { action, loader } from "../../routes/api.planning";
import { planningResponseSchema } from "./contract";

describe("POST /api/planning", () => {
  it("returns proposed issues for a valid app request", async () => {
    const response = await action({
      request: new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idea: "Build a web app that helps neighborhood groups coordinate shared gardens.",
        }),
      }),
    });

    const payload = planningResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(payload.type).toBe("success");
    if (payload.type !== "success") throw new Error("Expected a success payload.");
    expect(payload.result.isAppRequest).toBe(true);
    expect(payload.result.issues).toHaveLength(3);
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
    const response = await action({
      request: new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: "" }),
      }),
    });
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
    const response = await action({
      request: new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"idea":',
      }),
    });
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
    const response = await action({
      request: new Request("http://localhost/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      }),
    });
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
});
