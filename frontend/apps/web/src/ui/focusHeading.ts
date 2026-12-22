/** Moves the focus to the screen's h1, so a screen reader reads where the member is. False when the screen has none yet. */
export const focusHeading = (): boolean => {
  const heading = document.querySelector<HTMLElement>("main h1");
  if (heading === null) return false;
  heading.tabIndex = -1;
  heading.focus();
  return true;
};
