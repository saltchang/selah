import type { StorybookConfig } from "@storybook/react-vite";

export default {
  framework: "@storybook/react-vite",
  stories: [
    "../src/**/*.stories.tsx",
    "../../../packages/ui/src/**/*.stories.tsx",
    "../../../packages/ui-domain/src/**/*.stories.tsx",
  ],
  addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
  core: { disableTelemetry: true },
  // TypeScript 7.0 lacks the compiler API that docgen and the components manifest read props with.
  typescript: { reactDocgen: "react-docgen", docgenSpecifier: "typescript6" },
} satisfies StorybookConfig;
