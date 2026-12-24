import type { SectionKind } from "@selah/core/domain/lyrics";
import type {
  Version,
  VersionField,
  VersionKind,
} from "@selah/core/domain/version";
import type { i18n as clientI18n } from "@selah/i18n";
import type { Message } from "./errors";

export const versionName: Message = /*i18n*/ {
  id: "library.scoreFiles.version",
  message: "Catalog number {number}",
};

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
  lyrics: /*i18n*/ { id: "library.version.lyrics", message: "Lyrics" },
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

/** The mark of a version's type in a list. */
export const kindMarks: Record<VersionKind, Message> = {
  translation: /*i18n*/ {
    id: "library.versionKind.translationMark",
    message: "T",
  },
  arrangement: /*i18n*/ {
    id: "library.versionKind.arrangementMark",
    message: "A",
  },
  recording: /*i18n*/ {
    id: "library.versionKind.recordingMark",
    message: "R",
  },
};

export const sectionNames: Record<SectionKind, Message> = {
  verse: /*i18n*/ { id: "library.sectionKind.verse", message: "Verse" },
  chorus: /*i18n*/ { id: "library.sectionKind.chorus", message: "Chorus" },
  bridge: /*i18n*/ { id: "library.sectionKind.bridge", message: "Bridge" },
  tag: /*i18n*/ { id: "library.sectionKind.tag", message: "Tag" },
  intro: /*i18n*/ { id: "library.sectionKind.intro", message: "Intro" },
};

/** The link to the lyrics alone. */
export const lyricsOnly: Message = /*i18n*/ {
  id: "library.version.lyricsOnly",
  message: "Lyrics only",
};

export const notFilledIn: Message = /*i18n*/ {
  id: "library.version.notFilledIn",
  message: "Not filled in",
};

/** The key with the music signs, such as `E♭` for `Eb`. */
export const keyName = (key: string): string =>
  key.replace("#", "♯").replace("b", "♭");

// Chromium leaves the names of these languages out of Intl.DisplayNames:
// https://chromium.googlesource.com/chromium/deps/icu/+/refs/heads/main/filters/common.json
const unnamedLanguages: Partial<Record<string, Message>> = {
  nan: /*i18n*/ { id: "library.language.nan", message: "Min Nan Chinese" },
  hak: /*i18n*/ { id: "library.language.hak", message: "Hakka Chinese" },
};

/** The name of a language in the member's language, such as `閩南語` for `nan`. */
export const languageName = (
  tag: string,
  i18n: Readonly<Pick<typeof clientI18n, "_" | "locale">>,
): string => {
  const name = unnamedLanguages[tag];
  if (name !== undefined) return i18n._(name);
  return (
    new Intl.DisplayNames([i18n.locale], { type: "language" }).of(tag) ?? tag
  );
};

/** The type and the language of a version in one line, such as `Translation · English`. */
export const aboutVersion = (
  { kind, language }: Readonly<Pick<Version, "kind" | "language">>,
  i18n: Readonly<Pick<typeof clientI18n, "_" | "locale">>,
): string =>
  [i18n._(kindNames[kind]), language && languageName(language, i18n)]
    .filter(Boolean)
    .join(" · ");
