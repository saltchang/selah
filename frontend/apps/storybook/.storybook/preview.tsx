import type { Preview } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { I18nProvider } from "@selah/ui/I18nProvider";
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

// The locale toolbar sets the language of the text that React Aria Components has built in, as a screen of the client
// would, and the page's lang, so a screen reader reads the text in that language.
const withLocale = (
  Story: () => ReactNode,
  { globals }: Readonly<{ globals: Readonly<Record<string, unknown>> }>,
) => {
  const locale = String(globals["locale"]);
  document.documentElement.lang = locale;
  return (
    <I18nProvider locale={locale}>
      <Story />
    </I18nProvider>
  );
};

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
      description: "Locale of the built-in text of React Aria Components",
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
