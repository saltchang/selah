// Checks that the stories' play functions share: keyboard focus, a visible focus ring and the touch target. Each
// check takes a function that finds the element, because the lint asks for read-only parameters and a DOM element is
// not one.
import { expect, userEvent } from "storybook/test";

export type Find = () => Element;

const MAX_TABS = 20;
const MIN_TARGET = 44;

// React Aria puts the input of a checkbox, a radio or a slider thumb in a hidden span of its own.
const VISIBLE_SPAN = "span:not(:has(input))";

/** Finds the visible part of a checkbox, a radio or a slider thumb inside the element that `find` finds. */
export const visiblePartOf =
  (find: Find): Find =>
  () =>
    find().querySelector(VISIBLE_SPAN) ?? find();

/** Finds the closest ancestor that matches the selector, such as the group of a field's input. */
export const closest =
  (find: Find, selector: string): Find =>
  () =>
    find().closest(selector) ?? find();

/** Presses Tab until the element has focus, as a keyboard user reaches it. */
export const tabTo = async (find: Find): Promise<void> => {
  for (
    let tab = 0;
    tab < MAX_TABS && document.activeElement !== find();
    tab += 1
  ) {
    await userEvent.tab();
  }
  await expect(document.activeElement).toBe(find());
};

/** The outline is at least 2 px wide, so the focus ring shows. */
export const expectFocusRing = async (find: Find): Promise<void> => {
  const style = getComputedStyle(find());
  await expect(style.outlineStyle).not.toBe("none");
  await expect(Number.parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
};

// A transparent ::before with negative insets enlarges the target beyond the element's box.
const outset = (value: string): number =>
  -Math.min(0, Number.parseFloat(value) || 0);

/** The area that takes a tap is at least 44 × 44 CSS pixels. */
export const expectTarget = async (find: Find): Promise<void> => {
  const element = find();
  const box = element.getBoundingClientRect();
  const before = getComputedStyle(element, "::before");
  const enlarges = before.content !== "none" && before.position === "absolute";
  const width =
    box.width + (enlarges ? outset(before.left) + outset(before.right) : 0);
  const height =
    box.height + (enlarges ? outset(before.top) + outset(before.bottom) : 0);
  await expect(width).toBeGreaterThanOrEqual(MIN_TARGET);
  await expect(height).toBeGreaterThanOrEqual(MIN_TARGET);
};

// A point 21 px from the center: at 22 px, Chromium counts the edge of a 44 px element as the next element.
const HIT_OFFSET = MIN_TARGET / 2 - 1;

const focused: Find = () => {
  const element = document.activeElement;
  if (element === null) throw new Error("no element has focus");
  return element;
};

/**
 * Checks the focused element: its focus ring shows, and the points 21 px from its center take a tap on it. Unlike
 * expectTarget, the hit test also finds a target that a parent with overflow clips. Render the element at least 4 px
 * from the edges of the viewport.
 */
export const expectFocusTarget = async (): Promise<void> => {
  await expectFocusRing(focused);
  const element = focused();
  const { left, top, width, height } = element.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const points = [
    [x - HIT_OFFSET, y],
    [x + HIT_OFFSET, y],
    [x, y - HIT_OFFSET],
    [x, y + HIT_OFFSET],
  ] as const;
  const missed = points.filter(
    ([px, py]) => !element.contains(document.elementFromPoint(px, py)),
  );
  await expect(missed, "points outside the hit target").toEqual([]);
};

/** Holds the primary mouse button down on the element, so the story shows its pressed state. */
export const holdPress = async (find: Find): Promise<void> => {
  await userEvent.pointer({ keys: "[MouseLeft>]", target: find() });
};

/** Moves the mouse over the element, so the story shows its hover state. */
export const hover = async (find: Find): Promise<void> => {
  await userEvent.hover(find());
};

/**
 * The computed values that a story compares with the prototype. Colors are the names of color tokens, as `ink`, or
 * `transparent`. A font size is a number of pixels or the name of a font size token, as `fs-md`, whose value changes
 * with the viewport.
 */
export type Measures = Readonly<
  Partial<{
    height: number;
    width: number;
    fontSize: number | string;
    fontWeight: number;
    letterSpacing: number;
    color: string;
    backgroundColor: string;
    borderColor: string;
    borderRadius: number;
    paddingInline: number;
    gap: number;
    opacity: number;
    textAlign: string;
    borderBottomWidth: number;
    borderStyle: string;
    justifyContent: string;
  }>
>;

const px = (value: string): number => Number.parseFloat(value) || 0;
const styleOf = (find: Find): CSSStyleDeclaration => getComputedStyle(find());
const boxOf = (find: Find): DOMRect => find().getBoundingClientRect();

const readers: Readonly<
  Record<keyof Measures, (find: Find) => number | string>
> = {
  height: (find) => Math.round(boxOf(find).height),
  width: (find) => Math.round(boxOf(find).width),
  fontSize: (find) => px(styleOf(find).fontSize),
  fontWeight: (find) => Number(styleOf(find).fontWeight),
  letterSpacing: (find) => px(styleOf(find).letterSpacing),
  color: (find) => styleOf(find).color,
  backgroundColor: (find) => styleOf(find).backgroundColor,
  borderColor: (find) => styleOf(find).borderTopColor,
  borderRadius: (find) => px(styleOf(find).borderTopLeftRadius),
  paddingInline: (find) => px(styleOf(find).paddingInlineStart),
  gap: (find) => px(styleOf(find).columnGap),
  opacity: (find) => Number(styleOf(find).opacity),
  textAlign: (find) => styleOf(find).textAlign,
  borderBottomWidth: (find) => px(styleOf(find).borderBottomWidth),
  borderStyle: (find) => styleOf(find).borderTopStyle,
  justifyContent: (find) => styleOf(find).justifyContent,
};

const COLORS = new Set<keyof Measures>([
  "color",
  "backgroundColor",
  "borderColor",
]);

// The browser resolves a token to the same value that getComputedStyle returns for an element that uses it.
const resolve = (property: "color" | "fontSize", value: string): string => {
  const probe = document.createElement("span");
  probe.style[property] = value;
  document.body.append(probe);
  const resolved = getComputedStyle(probe)[property];
  probe.remove();
  return resolved;
};

const expectedOf = (
  key: keyof Measures,
  value: number | string | undefined,
): number | string | undefined => {
  if (typeof value !== "string") return value;
  if (COLORS.has(key))
    return resolve(
      "color",
      value === "transparent" ? value : `var(--color-${value})`,
    );
  if (key === "fontSize")
    return px(resolve("fontSize", `var(--text-${value})`));
  return value;
};

/** The element's computed height, font, color tokens, radius and spacing are the values the prototype uses. */
export const expectMeasures = async (
  find: Find,
  measures: Measures,
): Promise<void> => {
  const keys = Object.keys(measures) as (keyof Measures)[];
  const actual = Object.fromEntries(
    keys.map((key) => [key, readers[key](find)]),
  );
  const expected = Object.fromEntries(
    keys.map((key) => [key, expectedOf(key, measures[key])]),
  );
  await expect(actual).toEqual(expected);
};
