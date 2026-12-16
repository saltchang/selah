// What the stories share: the dark theme and the checks of the play functions of interactive stories,
// docs/architecture/design-system.md#規則
import { expect, screen } from "storybook/test";

export const dark = { globals: { theme: "dark" } } as const;

// The element with this role and name has focus and shows an outline at least 2 px wide. Its layout box, which leaves
// out the scale of an overlay's opening transition, is at least 44 × 44 CSS pixels, the hit-min token.
export const expectFocusedTarget = async (
  role: string,
  name: string,
): Promise<void> => {
  const element = screen.getByRole(role, { name });
  await expect(element).toHaveFocus();
  const { outlineStyle, outlineWidth } = getComputedStyle(element);
  await expect(outlineStyle).not.toBe("none");
  await expect(Number.parseFloat(outlineWidth)).toBeGreaterThanOrEqual(2);
  await expect(
    Math.min(element.offsetWidth, element.offsetHeight),
  ).toBeGreaterThanOrEqual(44);
};

// The element with this role and name sits under an element that hides it from screen readers and the pointer, as
// a modal overlay does to the rest of the page.
export const expectHidden = async (role: string, name: string): Promise<void> =>
  expect(
    screen
      .getByRole(role, { name, hidden: true })
      .closest("[inert], [aria-hidden=true]"),
  ).not.toBeNull();

const HIT_MIN = 44;

const focusedElement = (): HTMLElement => {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement))
    throw new Error("no element has focus");
  return element;
};

/**
 * Checks the focused element: its focus outline is visible and its hit target is at least 44 × 44 px. The check hit
 * tests the points 21 px from its center, because an element smaller than 44 px may extend its hit target with a
 * transparent ::before, and a parent with overflow may clip a larger one. Render the element at least 4 px from the
 * edges of the viewport.
 */
export const expectFocusTarget = async (): Promise<void> => {
  const element = focusedElement();
  const { outlineStyle, outlineWidth } = getComputedStyle(element);
  await expect(outlineStyle).not.toBe("none");
  await expect(Number.parseFloat(outlineWidth)).toBeGreaterThanOrEqual(2);
  const { left, top, width, height } = element.getBoundingClientRect();
  const [x, y, half] = [left + width / 2, top + height / 2, HIT_MIN / 2 - 1];
  const points = [
    [x - half, y],
    [x + half, y],
    [x, y - half],
    [x, y + half],
  ] as const;
  const missed = points.filter(
    ([px, py]) => !element.contains(document.elementFromPoint(px, py)),
  );
  await expect(missed, "points outside the hit target").toEqual([]);
};
