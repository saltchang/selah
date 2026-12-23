import type { VersionField, VersionKind } from "@selah/core/domain/version";
import type { Message } from "./errors";

/** The names of a version's fields. */
export const versionLabels: Record<VersionField, Message> = {
  catalogNumber: /*i18n*/ {
    id: "library.version.catalogNumber",
    message: "Catalog number",
  },
  kind: /*i18n*/ { id: "library.version.kind", message: "Version type" },
  language: /*i18n*/ { id: "library.version.language", message: "Language" },
  key: /*i18n*/ { id: "library.version.key", message: "Key" },
  timeSignature: /*i18n*/ {
    id: "library.version.timeSignature",
    message: "Time signature",
  },
  bpm: /*i18n*/ { id: "library.version.bpm", message: "BPM" },
  copyright: /*i18n*/ {
    id: "library.version.copyright",
    message: "Copyright notice",
  },
};

export const kindNames: Record<VersionKind, Message> = {
  translation: /*i18n*/ {
    id: "library.versionKind.translation",
    message: "Translation",
  },
  arrangement: /*i18n*/ {
    id: "library.versionKind.arrangement",
    message: "Arrangement",
  },
  recording: /*i18n*/ {
    id: "library.versionKind.recording",
    message: "Recording",
  },
};

export const notFilledIn: Message = /*i18n*/ {
  id: "library.version.notFilledIn",
  message: "Not filled in",
};

/** The key with the music signs, such as `E♭` for `Eb`. */
export const keyName = (key: string): string =>
  key.replace("#", "♯").replace("b", "♭");

/** The name of a language in the member's language, such as `閩南語` for `nan`. */
export const languageName = (tag: string, locale: string): string =>
  new Intl.DisplayNames([locale], { type: "language" }).of(tag) ?? tag;
