import type { Preview } from "@storybook/react-vite";
import type { ReactNode } from "react";
import "./preview.css";

// The theme toolbar sets the color-scheme meta element, as a member's theme setting would.
const withTheme = (
  Story: () => ReactNode,
  { globals }: Readonly<{ globals: Readonly<Record<string, unknown>> }>,
) => {
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute("content", globals["theme"] === "dark" ? "dark" : "light");
  return Story();
};

export default {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: "Color theme",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light" },
  parameters: { a11y: { test: "error" } },
} satisfies Preview;
