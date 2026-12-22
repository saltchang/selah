/** Moves the focus to the screen's heading, so a screen reader reads where the member is. False when the screen has none yet. */
export const focusHeading = (selector = "main h1"): boolean => {
  const heading = document.querySelector<HTMLElement>(selector);
  if (heading === null) return false;
  heading.tabIndex = -1;
  heading.focus();
  return true;
};
