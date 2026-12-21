// The six screens of docs/architecture/design-system.md#六種畫面, and the screenshots that ui-check takes of a story.
export type Size = Readonly<{ width: number; height: number }>;
type Screen = Readonly<{
  name: string;
  /** The size of a Board frame. */
  frame: Size;
  /** The narrowest and the widest size of the screen, which ui-check screenshots. */
  limits: readonly Size[];
}>;
export type Shot = Readonly<{ name: string; caption: string; screen?: string }>;
type PageShot = Shot & Size & Readonly<{ screen: string }>;

export const screens: readonly Screen[] = [
  {
    name: "手機直放",
    frame: { width: 390, height: 844 },
    limits: [
      { width: 320, height: 844 },
      { width: 599, height: 844 },
    ],
  },
  {
    name: "手機橫放",
    frame: { width: 844, height: 390 },
    limits: [
      { width: 568, height: 320 },
      { width: 956, height: 440 },
    ],
  },
  {
    name: "平板直放",
    frame: { width: 820, height: 1180 },
    limits: [
      { width: 600, height: 1180 },
      { width: 839, height: 1180 },
    ],
  },
  {
    name: "平板橫放",
    frame: { width: 1180, height: 820 },
    limits: [
      { width: 840, height: 820 },
      { width: 1199, height: 820 },
    ],
  },
  {
    name: "桌機小",
    frame: { width: 1440, height: 900 },
    limits: [
      { width: 1200, height: 900 },
      { width: 1599, height: 900 },
    ],
  },
  {
    name: "桌機大",
    frame: { width: 2560, height: 1440 },
    limits: [
      { width: 1600, height: 1440 },
      { width: 2560, height: 1440 },
    ],
  },
];

export const themes = ["light", "dark"] as const;
export type Theme = (typeof themes)[number];

export const isPage = (id: string): boolean => id.startsWith("pages-");

export const pageShots = (id: string, theme: Theme): readonly PageShot[] =>
  screens.flatMap(({ name: screen, limits }) =>
    limits.map(({ width, height }) => ({
      name: `${id}-${width}-${theme}`,
      caption: `${width} px · ${theme === "dark" ? "深色" : "淺色"}`,
      screen,
      width,
      height,
    })),
  );

/** The screenshots of a story: one of a component, and one of a page for each limit of each screen in each theme. */
export const shotsOf = (id: string): readonly Shot[] =>
  isPage(id)
    ? themes.flatMap((theme) => pageShots(id, theme))
    : [{ name: id, caption: "" }];
