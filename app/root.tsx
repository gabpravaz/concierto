import {
  Box,
  Code,
  ColorSchemeScript,
  Container,
  MantineProvider,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import "@mantine/core/styles.css";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import { theme } from "./theme/theme";
import "./app.css";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <ColorSchemeScript defaultColorScheme="auto" />
        <Meta />
        <Links />
      </head>
      <body>
        <MantineProvider theme={theme} defaultColorScheme="auto">
          {children}
          <ScrollRestoration />
          <Scripts />
        </MantineProvider>
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404 ? "The requested page could not be found." : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <Box component="main" className="error-page">
      <Container size="sm">
        <Paper component="section" className="error-card" withBorder p={{ base: "lg", sm: "xl" }}>
          <Stack gap="lg">
            <Box>
              <Text className="eyebrow">concierto</Text>
              <Title order={1} mt="xs">
                {message}
              </Title>
              <Text c="dimmed" mt="sm">
                {details}
              </Text>
            </Box>
            {stack && (
              <Code block className="error-stack">
                {stack}
              </Code>
            )}
          </Stack>
        </Paper>
      </Container>
    </Box>
  );
}
