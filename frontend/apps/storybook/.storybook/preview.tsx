import type { Preview } from "@storybook/react-vite";
import { LocaleProvider } from "@selah/ui/LocaleProvider";
import type { ReactNode } from "react";
import "./preview.css";

// The theme toolbar sets the color-scheme meta element, as a member's theme setting would. Story tests in Vitest
// do not load preview-head.html, so the decorator adds the element when it is missing.
const colorSchemeMeta = (): HTMLMetaElement => {
  const existing = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (existing !== null) return existing;
  const meta = document.createElement("meta");
  meta.name = "color-scheme";
  document.head.append(meta);
  return meta;
};

const withTheme = (
  Story: () => ReactNode,
  { globals }: Readonly<{ globals: Readonly<Record<string, unknown>> }>,
) => {
  colorSchemeMeta().content = globals["theme"] === "dark" ? "dark" : "light";
  return Story();
};

// The locale toolbar sets the locale of React Aria Components' own text, as the client's locale setting will.
const withLocale = (
  Story: () => ReactNode,
  { globals }: Readonly<{ globals: Readonly<Record<string, unknown>> }>,
) => (
  <LocaleProvider
    locale={
      typeof globals["locale"] === "string" ? globals["locale"] : "zh-Hant-TW"
    }
  >
    <Story />
  </LocaleProvider>
);

export default {
  decorators: [withTheme, withLocale],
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
    locale: {
      description: "Locale",
      toolbar: {
        title: "Locale",
        icon: "globe",
        items: [
          { value: "zh-Hant-TW", title: "正體中文" },
          { value: "en", title: "English" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light", locale: "zh-Hant-TW" },
  parameters: {
    a11y: {
      test: "error",
      options: {
        runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    },
  },
} satisfies Preview;
