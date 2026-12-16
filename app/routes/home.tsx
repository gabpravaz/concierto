import { Box, Container, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { ApplicationShell } from "../components/ApplicationShell";
import classes from "./home.module.css";

export function meta() {
  return [
    { title: "concierto" },
    { name: "description", content: "Start a new project with concierto." },
  ];
}

export default function Home() {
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
