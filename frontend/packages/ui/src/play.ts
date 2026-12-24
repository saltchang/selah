// What the stories share: the dark theme and the checks of the play functions of interactive stories,
// docs/architecture/design-system.md#規則
import { expect, screen, waitFor } from "storybook/test";

export const dark = { globals: { theme: "dark" } } as const;

// The element with this role and name has focus and shows an outline at least 2 px wide. Its layout box, which leaves
// out the scale of an overlay's opening transition, is at least 44 × 44 CSS pixels, the hit-min token.
export const expectFocusedTarget = async (
  role: string,
  name: string,
): Promise<void> => {
  const element = screen.getByRole(role, { name });
  // React Aria returns focus one frame after an overlay leaves the page.
  await waitFor(() => expect(element).toHaveFocus());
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

// Opens the story at a width from .storybook/preview.tsx, in Vitest and in the screenshots of scripts/story.ts.
export const viewport = (width: 360 | 639 | 640 | 767 | 1199 | 1200) =>
  ({ globals: { viewport: { value: `w${width}` } } }) as const;
