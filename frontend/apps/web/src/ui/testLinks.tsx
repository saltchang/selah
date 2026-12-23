import type { LibraryActions } from "./MusicWorkList";

const none = () => Promise.resolve({ ok: true as const, value: [] });
const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

/** The links of a library without themes, scripture references and related works. */
export const noLinks: LibraryActions["links"] = {
  themes: none,
  worksWithTheme: () =>
    Promise.resolve({ ok: true, value: { items: [], nextCursor: null } }),
  themesOf: none,
  referencesOf: none,
  relatedTo: none,
  addTheme: refused,
  removeTheme: refused,
  addReference: refused,
  removeReference: refused,
  relate: refused,
  unrelate: refused,
};
