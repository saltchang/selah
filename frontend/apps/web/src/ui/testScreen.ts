/** jsdom has no matchMedia. Answers the media queries of a minimum width for a screen that is `width` px wide. */
export const matchMediaAt = (width: number) => (query: string) => ({
  matches: width >= Number(/(\d+)px/.exec(query)?.[1]),
  addEventListener: () => {},
  removeEventListener: () => {},
});

// The search box and the filters read the width. The tests run as on a wide screen.
Object.assign(globalThis, { matchMedia: matchMediaAt(1280) });
