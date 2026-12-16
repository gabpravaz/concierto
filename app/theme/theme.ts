import { createTheme, type MantineThemeOverride, rem } from "@mantine/core";

export const theme: MantineThemeOverride = createTheme({
  primaryColor: "ink",
  colors: {
    ink: [
      "#f4f4f1",
      "#e7e7e1",
      "#d0d1c8",
      "#b5b7ac",
      "#95998a",
      "#717666",
      "#52584c",
      "#3f443a",
      "#2f332b",
      "#20231d",
    ],
  },
  fontFamily:
    "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  headings: {
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    fontWeight: "600",
  },
  radius: {
    xs: rem(6),
    sm: rem(10),
    md: rem(14),
    lg: rem(20),
    xl: rem(28),
  },
  spacing: {
    xs: rem(6),
    sm: rem(12),
    md: rem(20),
    lg: rem(32),
    xl: rem(48),
  },
  shadows: {
    xs: "0 4px 16px rgb(38 42 33 / 5%)",
    sm: "0 14px 45px rgb(38 42 33 / 8%)",
    md: "0 18px 60px rgb(38 42 33 / 12%)",
  },
  defaultRadius: "md",
  components: {
    TextInput: {
      defaultProps: {
        radius: "lg",
        size: "xl",
      },
    },
  },
});
