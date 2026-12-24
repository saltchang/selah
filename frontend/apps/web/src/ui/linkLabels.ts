export const linkLabels = {
  themes: /*i18n*/ { id: "library.links.themes", message: "Themes" },
  references: /*i18n*/ {
    id: "library.links.references",
    message: "Scripture references",
  },
  related: /*i18n*/ { id: "library.links.related", message: "Related works" },
} as const;

/** The works that have the theme. */
export const themeHref = (name: string): string =>
  `/search?${new URLSearchParams({ theme: name }).toString()}`;
