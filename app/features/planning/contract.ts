import { z } from "zod";

export const planningRequestSchema = z
  .object({
    idea: z
      .string()
      .trim()
      .min(10, "Describe the app idea in at least 10 characters.")
      .max(5_000, "Keep the app idea to 5,000 characters or fewer."),
  })
  .strict();

export type PlanningRequest = z.infer<typeof planningRequestSchema>;

const proposedIssueSchema = z.object({
  title: z.string(),
  summary: z.string(),
  acceptanceCriteria: z.array(z.string()),
  labels: z.array(z.string()),
  dependencies: z.array(z.string()),
});

export type ProposedIssue = z.infer<typeof proposedIssueSchema>;

const planningResultSchema = z.discriminatedUnion("isAppRequest", [
  z.object({
    isAppRequest: z.literal(true),
    reason: z.string(),
    summary: z.string(),
    issues: z.array(proposedIssueSchema).min(1),
  }),
  z.object({
    isAppRequest: z.literal(false),
    reason: z.string(),
    summary: z.string(),
    issues: z.array(proposedIssueSchema).length(0),
  }),
]);

export type PlanningResult = z.infer<typeof planningResultSchema>;

export const planningIssueLabels = ["planning", "product", "implementation", "quality"] as const;

const validationErrorSchema = z.object({
  kind: z.literal("validation"),
  message: z.string(),
  fieldErrors: z.array(
    z.object({
      path: z.array(z.union([z.string(), z.number()])),
      message: z.string(),
    }),
  ),
});

const transportErrorSchema = z.object({
  kind: z.literal("transport"),
  code: z.enum([
    "invalid_body",
    "unsupported_content_type",
    "method_not_allowed",
    "github_not_connected",
    "repository_required",
    "repository_access_revoked",
    "github_unavailable",
    "internal",
  ]),
  message: z.string(),
});

export type PlanningValidationError = z.infer<typeof validationErrorSchema>;
export type PlanningTransportError = z.infer<typeof transportErrorSchema>;

export const planningResponseSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("progress"),
    stage: z.enum(["validating", "planning"]),
    message: z.string(),
  }),
  z.object({
    type: z.literal("error"),
    error: z.discriminatedUnion("kind", [validationErrorSchema, transportErrorSchema]),
  }),
  z.object({
    type: z.literal("success"),
    result: planningResultSchema,
  }),
]);

export type PlanningResponse = z.infer<typeof planningResponseSchema>;
export type PlanningProgressPayload = Extract<PlanningResponse, { type: "progress" }>;
export type PlanningErrorPayload = Extract<PlanningResponse, { type: "error" }>;
export type PlanningSuccessPayload = Extract<PlanningResponse, { type: "success" }>;
