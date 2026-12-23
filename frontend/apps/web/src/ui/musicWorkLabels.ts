import type { MusicWorkField } from "@selah/core/domain/library";
import type { Message } from "./errors";

/** The names of a work's fields. */
export const fieldLabels: Record<MusicWorkField, Message> = {
  title: /*i18n*/ { id: "library.musicWork.title", message: "Title" },
  subtitle: /*i18n*/ { id: "library.musicWork.subtitle", message: "Subtitle" },
  year: /*i18n*/ { id: "library.musicWork.year", message: "Year" },
  background: /*i18n*/ {
    id: "library.musicWork.background",
    message: "Background",
  },
  interpretation: /*i18n*/ {
    id: "library.musicWork.interpretation",
    message: "Interpretation",
  },
};

export const invalidTitle: Message = /*i18n*/ {
  id: "library.musicWork.invalidTitle",
  message: "Enter a title of 1 to 200 characters.",
};

/** The name of the screen that adds a work, and of the links to it. */
export const newWorkTitle: Message = /*i18n*/ {
  id: "library.createMusicWork.title",
  message: "New music work",
};
