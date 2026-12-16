import { z } from "zod";

export const repositorySchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  fullName: z.string().min(1),
  owner: z.string().min(1),
  private: z.boolean(),
  defaultBranch: z.string().min(1),
});

export type Repository = z.infer<typeof repositorySchema>;

export const repositorySelectionSchema = z.object({
  repositoryId: z.coerce.number().int().positive(),
});

export const repositoryListResponseSchema = z.object({
  repositories: z.array(repositorySchema),
  selectedRepository: repositorySchema.nullable(),
});

export type RepositoryListResponse = z.infer<typeof repositoryListResponseSchema>;
