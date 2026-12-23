// jsdom has no matchMedia, which the search box reads. The tests run as on a wide screen.
Object.assign(globalThis, {
  matchMedia: () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
});
