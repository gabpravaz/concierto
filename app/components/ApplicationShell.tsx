import { AppShell, Badge, Box, Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./ApplicationShell.module.css";

type ApplicationShellProps = {
  children: ReactNode;
};

export function ApplicationShell({ children }: ApplicationShellProps) {
  return (
    <AppShell header={{ height: { base: 64, sm: 76 } }} padding={0}>
      <AppShell.Header className={classes.header}>
        <Group justify="space-between" h="100%" px={{ base: "md", sm: "xl" }} wrap="nowrap">
          <Text component="a" href="/" className={classes.brand} aria-label="Concierto home">
            concierto<span aria-hidden="true">.</span>
          </Text>
          <Badge variant="light" color="ink" size="sm" radius="xl" className={classes.badge}>
            Project composer
          </Badge>
        </Group>
      </AppShell.Header>
      <AppShell.Main>
        <Box className={classes.main}>{children}</Box>
      </AppShell.Main>
    </AppShell>
  );
}
