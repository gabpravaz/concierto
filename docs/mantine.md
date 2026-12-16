# Mantine conventions

References: [Mantine getting started](https://mantine.dev/getting-started/),
[Mantine components](https://mantine.dev/core/).

## Supported UI packages

- `@mantine/core` is the default component and styling package.
- `@mantine/hooks` is the supported utility package for browser and component hooks.
- Add a Mantine extension (dates, forms, notifications, charts, and similar) only when a feature
  needs it. Prefer one Mantine extension over a competing package that duplicates it.
- Import `@mantine/core/styles.css` once in `app/root.tsx`. Mount one `MantineProvider` near the
  application root and keep all Mantine UI below it.

## Theme and color scheme

- Define shared design tokens in a single typed Mantine theme module when global defaults first need
  customization. Do not scatter repeated overrides through route modules.
- Prefer Mantine semantic component props and theme tokens over raw color, spacing, or breakpoint
  values. A theme override must solve a cross-component need.
- Keep the root provider's automatic color-scheme strategy and `ColorSchemeScript`. Any user color
  control should use Mantine's color-scheme APIs; do not add an independent dark-mode state.
- Verify both light and dark schemes when a change adds or customizes non-neutral visual styling.

## Layout and composition

- Build layouts from Mantine layout primitives such as `AppShell`, `Stack`, `Group`, `Grid`, and
  `Container`. Use responsive props or a mobile-first container query when the layout changes.
- Keep breakpoint behavior readable in the component instead of introducing a global utility for a
  single layout exception.
- Compose small semantic components. Use Mantine's `component`/`renderRoot` APIs only when changing
  the rendered element or integrating a real abstraction; do not wrap components for styling alone.
- Use accessible native labels and controls through Mantine components. Never use color alone to
  convey status.

## Styling ownership

- Own component-specific styles in a colocated CSS module. Use Mantine style props for small,
  directly readable layout choices and theme values.
- Avoid global selectors, `!important`, brittle descendant selectors, and JavaScript viewport
  checks. Global CSS is limited to app-wide reset and foundation styles.
- Existing starter CSS and Tailwind integration are legacy until the first UI work replaces them.
  New UI must use Mantine; do not expand the Tailwind utility surface.
- Preserve visible keyboard focus, reduced-motion preferences, and logical spacing in both writing
  directions.
