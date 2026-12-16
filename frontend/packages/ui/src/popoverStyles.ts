// Based on the styles of starters/tailwind/src/Popover.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only; the popover fades with the duration-base token, which is 0 ms when the device reduces
// motion. Popover and Menu share it.
export const popoverStyles =
  "rounded-md border border-line bg-card font-sans text-ink shadow-popover outline-0 transition duration-base ease-out entering:opacity-0 exiting:opacity-0 forced-colors:bg-[Canvas]";
