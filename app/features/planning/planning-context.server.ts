import { z } from "zod";
import {
  type AuthorizedPlanningContext,
  type PlanningContextResolver,
  PlanningFailure,
} from "./copilot-planner.server";

const repositoryHeaderSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_.-]{1,100}$/);

const githubRepositorySchema = z.object({
  owner: z.object({ login: z.string() }),
  name: z.string(),
  default_branch: z.string(),
});

function readGitHubToken(request: Request) {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer[ \t]+(\S+)$/i);
  if (!match) {
    throw new PlanningFailure(
      "authentication",
      "A per-user GitHub credential is required for planning.",
    );
  }
  return match[1];
}

export const resolvePlanningContext: PlanningContextResolver = async (request) => {
  const githubToken = readGitHubToken(request);
  const repositoryHeader = request.headers.get("x-concierto-repository");
  const parsedHeader = repositoryHeaderSchema.safeParse(repositoryHeader);

  if (!parsedHeader.success) {
    throw new PlanningFailure(
      "authorization",
      "Select an accessible GitHub repository before planning.",
    );
  }

  const [owner, repository] = parsedHeader.data.split("/", 2);
  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: ["Bearer", githubToken].join(" "),
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "concierto-planning",
        },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch (error) {
    if (error instanceof Error && /timeout|aborted/i.test(`${error.name} ${error.message}`)) {
      throw new PlanningFailure("timeout", "Repository access verification timed out.");
    }
    throw new PlanningFailure(
      "authorization",
      "The selected repository could not be verified for the connected user.",
    );
  }

  if (response.status === 401) {
    throw new PlanningFailure(
      "authentication",
      "The connected GitHub credential is invalid or expired.",
    );
  }
  if (response.status === 403) {
    throw new PlanningFailure(
      "authorization",
      "GitHub access to the selected repository was denied.",
    );
  }
  if (response.status === 404) {
    throw new PlanningFailure(
      "authorization",
      "The selected repository is unavailable to the connected GitHub user.",
    );
  }
  if (!response.ok) {
    throw new PlanningFailure("model", "The authorized repository context could not be verified.");
  }

  const parsedRepository = githubRepositorySchema.safeParse(await response.json());
  if (!parsedRepository.success) {
    throw new PlanningFailure(
      "authorization",
      "GitHub returned invalid repository authorization metadata.",
    );
  }

  return {
    githubToken,
    repository: {
      owner: parsedRepository.data.owner.login,
      name: parsedRepository.data.name,
      defaultBranch: parsedRepository.data.default_branch,
    },
  } satisfies AuthorizedPlanningContext;
};
