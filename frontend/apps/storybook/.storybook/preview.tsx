import type { Preview } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { I18nProvider } from "@selah/ui/I18nProvider";
import { textLocale } from "@selah/ui/storyText";
import "./preview.css";

type Context = Readonly<{ globals: Readonly<Record<string, unknown>> }>;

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

const withTheme = (Story: () => ReactNode, { globals }: Context) => {
  colorSchemeMeta().content = globals["theme"] === "dark" ? "dark" : "light";
  return Story();
};

// The locale toolbar sets the language of the text that React Aria Components has built in, as a screen of the client
// would, and the page's lang, so a screen reader reads the text in that language.
const withLocale = (Story: () => ReactNode, { globals }: Context) => {
  const locale = String(globals["locale"]);
  document.documentElement.lang = locale;
  return (
    <I18nProvider locale={locale}>
      <Story />
    </I18nProvider>
  );
};

type Loaded = Context &
  Readonly<{
    storyGlobals: Readonly<Record<string, unknown>>;
    tags: readonly string[];
  }>;

// A component story reads its sample text while its module loads, so the page loads again with the toolbar's locale in
// its URL. The Board, tagged `!test`, stays open and gives the locale to its frames. A story that sets its own locale
// tests the built-in text only.
const loadInLocale = async ({ globals, storyGlobals, tags }: Loaded) => {
  const locale = String(globals["locale"]);
  const fixed = "locale" in storyGlobals || !tags.includes("test");
  // storyText reads every locale other than "en" as Chinese.
  if (fixed || (locale === "en") === (textLocale === "en")) return {};
  const url = new URL(window.location.href);
  const kept = (url.searchParams.get("globals") ?? "")
    .split(";")
    .filter((entry) => entry !== "" && !entry.startsWith("locale:"));
  url.searchParams.set("globals", [...kept, `locale:${locale}`].join(";"));
  window.location.replace(url);
  // The story must not render in the old language before the page leaves.
  return new Promise<never>(() => undefined);
};

export default {
  loaders: [loadInLocale],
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
      description:
        "Language of the sample text and of the built-in text of React Aria Components",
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
    // The widths just below and at the sm, md and xl breakpoint tokens, for the stories of a layout that changes there.
    // scripts/story.ts opens a story at its viewport's size, as Vitest does.
    viewport: {
      options: Object.fromEntries(
        [360, 639, 640, 767, 1199, 1200].map((width) => [
          `w${width}`,
          {
            name: `${width} px`,
            styles: { width: `${width}px`, height: "900px" },
          },
        ]),
      ),
    },
    a11y: {
      test: "error",
      options: {
        runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    },
  },
} satisfies Preview;
