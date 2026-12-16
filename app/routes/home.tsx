import {
  Alert,
  Box,
  Button,
  Container,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { data, Form, redirect, useActionData, useLoaderData } from "react-router";
import { ApplicationShell } from "../components/ApplicationShell";
import {
  disconnectGithub,
  loadRepositoryState,
  selectRepository,
} from "../features/github/github.server";
import classes from "./home.module.css";

export function meta() {
  return [
    { title: "concierto" },
    { name: "description", content: "Start a new project with concierto." },
  ];
}

export async function loader({ request }: { request: Request }) {
  const state = await loadRepositoryState(request);
  return data(
    {
      connected: state.connected,
      ...state.data,
      message: state.message,
    },
    { headers: state.sessionCookie ? { "Set-Cookie": state.sessionCookie } : undefined },
  );
}

export async function action({ request }: { request: Request }) {
  const form = await request.clone().formData();
  const intent = form.get("intent");
  try {
    if (intent === "disconnect") {
      const result = disconnectGithub(request);
      return redirect("/", { headers: result.headers });
    }
    if (intent === "select-repository") {
      const result = await selectRepository(request);
      return redirect("/", { headers: result.headers });
    }
    return data({ error: "The requested action is not supported." }, { status: 400 });
  } catch (error) {
    if (error instanceof Response) {
      return data({ error: await error.text() }, { status: error.status });
    }
    throw error;
  }
}

export default function Home() {
  const { connected, repositories, selectedRepository, message } = useLoaderData<typeof loader>();
  const actionResult = useActionData<typeof action>();
  const repositoryOptions = repositories.map((repository) => ({
    value: String(repository.id),
    label: repository.fullName,
  }));

  return (
    <ApplicationShell>
      <Box component="section" className={classes.page} aria-labelledby="landing-title">
        <Container size="md" className={classes.container}>
          <Stack align="center" gap={0}>
            <Text className="eyebrow">Ideas, composed into software</Text>
            <Title id="landing-title" order={1} className={classes.title} ta="center">
              Start with a thought.
              <br />
              Build with momentum.
            </Title>
            <Text className={classes.intro} ta="center">
              Describe the project on your mind. Concierto gives it a clear path from prompt to
              preview to GitHub.
            </Text>

            <Box component="section" className={classes.start} aria-labelledby="github-title">
              <Stack gap="sm">
                <Title id="github-title" order={2} size="h4">
                  GitHub repository
                </Title>
                {connected && message && <Alert color="yellow">{message}</Alert>}
                {!connected ? (
                  <>
                    <Text>{message ?? "Connect GitHub to choose an authorized repository."}</Text>
                    <Button component="a" href="/auth/github">
                      Connect GitHub
                    </Button>
                  </>
                ) : repositories.length === 0 ? (
                  <Text>No repositories are available to this GitHub connection.</Text>
                ) : (
                  <Form method="post">
                    <input type="hidden" name="intent" value="select-repository" />
                    <Stack gap="sm">
                      <Select
                        name="repositoryId"
                        label="Repository"
                        description="Only repositories this connection can access are listed."
                        data={repositoryOptions}
                        defaultValue={
                          selectedRepository ? String(selectedRepository.id) : undefined
                        }
                        placeholder="Choose a repository"
                        searchable
                        required
                      />
                      <Button type="submit">Use repository</Button>
                    </Stack>
                  </Form>
                )}
                {connected && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="disconnect" />
                    <Button type="submit" variant="subtle" color="gray">
                      Disconnect GitHub
                    </Button>
                  </Form>
                )}
                {actionResult && "error" in actionResult && (
                  <Alert color="red">{actionResult.error}</Alert>
                )}
              </Stack>
            </Box>

            <Box component="section" className={classes.start}>
              <TextInput
                id="project-name"
                name="project-name"
                label="Start a new project"
                placeholder="What would you like to build?"
                description="Keep it simple—you can refine the details next."
                autoComplete="off"
                classNames={{
                  label: classes.inputLabel,
                  input: classes.input,
                  description: classes.inputDescription,
                }}
              />
            </Box>

            <Group className={classes.steps} justify="center" gap="sm" aria-label="Project flow">
              <Text component="span">Prompt</Text>
              <Text component="span" aria-hidden="true">
                /
              </Text>
              <Text component="span">Preview</Text>
              <Text component="span" aria-hidden="true">
                /
              </Text>
              <Text component="span">GitHub</Text>
            </Group>
          </Stack>
        </Container>
      </Box>
    </ApplicationShell>
  );
}
