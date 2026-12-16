import { expect } from "storybook/test";

const HIT_MIN = 44;

const focused = (): HTMLElement => {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement))
    throw new Error("no element has focus");
  return element;
};

/**
 * Checks the focused element: its focus outline is visible and its hit target is at least 44 × 44 px. An element
 * smaller than 44 px may extend its hit target with a transparent ::before, so the check hit tests the points 21.5 px
 * from its center. Render the element at least 4 px from the edges of the viewport.
 */
export const expectFocusTarget = async (): Promise<void> => {
  const element = focused();
  const { outlineStyle, outlineWidth } = getComputedStyle(element);
  await expect(outlineStyle).not.toBe("none");
  await expect(Number.parseFloat(outlineWidth)).toBeGreaterThanOrEqual(2);
  const { left, top, width, height } = element.getBoundingClientRect();
  if (width >= HIT_MIN && height >= HIT_MIN) return;
  const [x, y, half] = [left + width / 2, top + height / 2, HIT_MIN / 2 - 0.5];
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
