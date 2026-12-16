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

const sanitizeText = (value: unknown) =>
  typeof value === "string"
    ? value
        .normalize("NFKC")
        .replaceAll(/./gu, (character) => {
          const code = character.charCodeAt(0);
          return code <= 8 ||
            code === 11 ||
            code === 12 ||
            (code >= 14 && code <= 31) ||
            code === 127
            ? " "
            : character;
        })
        .replace(/\s+/g, " ")
        .trim()
    : value;

const boundedText = (minimum: number, maximum: number) =>
  z.preprocess(sanitizeText, z.string().min(minimum).max(maximum));

export const planningIssueLabels = ["planning", "product", "implementation", "quality"] as const;

export const proposedIssueSchema = z
  .object({
    title: boundedText(3, 120),
    summary: boundedText(10, 500),
    acceptanceCriteria: z.array(boundedText(3, 240)).min(1).max(8),
    labels: z.array(z.enum(planningIssueLabels)).max(4),
    dependencies: z.array(boundedText(1, 120)).max(8),
  })
  .strict();

export type ProposedIssue = z.infer<typeof proposedIssueSchema>;

export const planningResultSchema = z.discriminatedUnion("isAppRequest", [
  z
    .object({
      isAppRequest: z.literal(true),
      reason: boundedText(3, 300),
      summary: boundedText(3, 600),
      issues: z.array(proposedIssueSchema).min(1).max(8),
    })
    .strict(),
  z
    .object({
      isAppRequest: z.literal(false),
      reason: boundedText(3, 300),
      summary: boundedText(3, 600),
      issues: z.array(proposedIssueSchema).length(0),
    })
    .strict(),
]);

export type PlanningResult = z.infer<typeof planningResultSchema>;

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
  code: z.enum(["invalid_body", "unsupported_content_type", "method_not_allowed", "internal"]),
  message: z.string(),
});

const plannerErrorSchema = z.object({
  kind: z.literal("planner"),
  code: z.enum([
    "authentication",
    "authorization",
    "model",
    "policy",
    "quota",
    "timeout",
    "invalid_output",
    "output_too_large",
  ]),
  message: z.string(),
});

export type PlanningValidationError = z.infer<typeof validationErrorSchema>;
export type PlanningTransportError = z.infer<typeof transportErrorSchema>;
export type PlanningPlannerError = z.infer<typeof plannerErrorSchema>;

export const planningResponseSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("progress"),
    stage: z.enum(["validating", "planning"]),
    message: z.string(),
  }),
  z.object({
    type: z.literal("error"),
    error: z.discriminatedUnion("kind", [
      validationErrorSchema,
      transportErrorSchema,
      plannerErrorSchema,
    ]),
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
