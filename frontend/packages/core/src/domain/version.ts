import { cleaned, isProse } from "./fields";
import type { MusicWorkName, MusicWorkSummary } from "./library";
import { areLyrics, cleanedSection, type LyricSection } from "./lyrics";
import type { ScoreFile } from "./scoreFile";

export const versionKinds = [
  "translation",
  "arrangement",
  "recording",
] as const;

/** How a version differs from the music work. */
export type VersionKind = (typeof versionKinds)[number];

/** What editors write about a version. Each field besides the catalog number and the kind may be absent. */
export interface VersionFields {
  readonly catalogNumber: number;
  readonly kind: VersionKind;
  /** A BCP 47 tag, such as `zh-Hant`. */
  readonly language: string | null;
  /** A note, an optional `#` or `b`, and `m` for a minor key, such as `Bb` or `F#m`. */
  readonly key: string | null;
  /** Such as `6/8`. */
  readonly timeSignature: string | null;
  readonly bpm: number | null;
  readonly copyright: string | null;
  /** The sections in their order. A version without lyrics has none. */
  readonly lyrics: readonly LyricSection[];
}

/** What editors write about a version that they add. The server picks the catalog number when it is `null`. */
export type NewVersion = Omit<VersionFields, "catalogNumber"> &
  Readonly<{ catalogNumber: number | null }>;

export type VersionField = keyof VersionFields;

/** What an editor typed: a text for each field, and the sections of the lyrics. */
export type TypedVersion = Readonly<
  Record<Exclude<VersionField, "lyrics">, string>
> &
  Readonly<Pick<VersionFields, "lyrics">>;

export interface Version extends VersionFields {
  readonly id: string;
  readonly revision: number;
  readonly scoreFiles: readonly ScoreFile[];
}

/** A version with the music work it belongs to. */
export interface VersionOfWork {
  readonly work: MusicWorkName;
  readonly version: Version;
}

/** A version as the server has it. The copy on a device does not say how many versions the work has. */
export interface VersionDetails extends VersionOfWork {
  readonly work: MusicWorkSummary;
}

const maxCatalogNumber = 2_147_483_647;

const isWithin = (text: string, least: number, most: number): boolean =>
  /^\d+$/.test(text) && Number(text) >= least && Number(text) <= most;

const isTimeSignature = (text: string): boolean => {
  const [, beats = "", unit = ""] =
    /^([1-9]\d?)\/(1|2|4|8|16|32)$/.exec(text) ?? [];
  return unit !== "" && isWithin(beats, 1, 32);
};

/** Whether the text has the form of the BCP 47 tags that the server accepts. */
export const isLanguageTag = (text: string): boolean =>
  /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$/.test(text);

const plainKey = (text: string): string =>
  text.replaceAll("♯", "#").replaceAll("♭", "b");

const orBlank =
  (accepts: (text: string) => boolean) =>
  (text: string): boolean =>
    text === "" || accepts(text);

const acceptsText: Readonly<
  Record<Exclude<VersionField, "lyrics">, (text: string) => boolean>
> = {
  catalogNumber: (text) => isWithin(text, 1, maxCatalogNumber),
  kind: (text) => versionKinds.some((kind) => kind === text),
  language: orBlank(isLanguageTag),
  key: orBlank((text) => /^[A-G][#b]?m?$/.test(plainKey(text))),
  timeSignature: orBlank(isTimeSignature),
  bpm: orBlank((text) => isWithin(text, 20, 400)),
  copyright: isProse,
};

const fieldsInOrder: readonly VersionField[] = [
  "catalogNumber",
  "kind",
  "language",
  "key",
  "timeSignature",
  "bpm",
  "copyright",
  "lyrics",
];

const accepts = (typed: TypedVersion, field: VersionField): boolean =>
  field === "lyrics"
    ? areLyrics(typed.lyrics)
    : acceptsText[field](cleaned(typed[field]));

type Parsed<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly invalid: readonly VersionField[] };

/** Checks what an editor typed by the rules of the server. A blank field besides the number and the kind becomes `null`. */
export const parseVersionFields = (
  typed: TypedVersion,
): Parsed<VersionFields> => {
  const invalid = fieldsInOrder.filter((field) => !accepts(typed, field));
  if (invalid.length > 0) return { ok: false, invalid };
  return {
    ok: true,
    value: {
      catalogNumber: Number(cleaned(typed.catalogNumber)),
      kind: cleaned(typed.kind) as VersionKind,
      language: cleaned(typed.language) || null,
      key: plainKey(cleaned(typed.key)) || null,
      timeSignature: cleaned(typed.timeSignature) || null,
      bpm: Number(cleaned(typed.bpm)) || null,
      copyright: cleaned(typed.copyright) || null,
      lyrics: typed.lyrics.map(cleanedSection),
    },
  };
};

/** Checks what an editor typed for a version to add, whose catalog number may be blank. */
export const parseNewVersion = (typed: TypedVersion): Parsed<NewVersion> => {
  if (cleaned(typed.catalogNumber) !== "") return parseVersionFields(typed);
  const parsed = parseVersionFields({ ...typed, catalogNumber: "1" });
  return parsed.ok
    ? { ok: true, value: { ...parsed.value, catalogNumber: null } }
    : parsed;
};

export type VersionGroup = "language" | "arrangement";

const groupOf = ({ kind }: Readonly<Pick<Version, "kind">>): VersionGroup =>
  kind === "translation" ? "language" : "arrangement";

/** The versions of a work by their group, without a group that has no version. */
export const groupedVersions = (
  versions: readonly Version[],
): readonly {
  readonly group: VersionGroup;
  readonly versions: readonly Version[];
}[] =>
  (["language", "arrangement"] as const)
    .map((group) => ({
      group,
      versions: versions.filter((version) => groupOf(version) === group),
    }))
    .filter(
      (grouped: Readonly<{ versions: readonly Version[] }>) =>
        grouped.versions.length > 0,
    );
