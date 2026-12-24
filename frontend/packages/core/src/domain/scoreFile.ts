export const scoreTypes = ["staff", "numbered", "chord", "lead"] as const;

export type ScoreType = (typeof scoreTypes)[number];

/** The largest score file the server accepts, 50 MB. */
export const maxScoreFileBytes = 52_428_800;

export interface ScoreFile {
  readonly id: string;
  readonly scoreType: ScoreType;
  /** `pdf`, `musicxml`, `mxl`, `midi`, or a format this client does not know. */
  readonly format: string;
  readonly size: number;
}

/** The score reader shows only PDF score files. */
export const isReadable = (file: Readonly<ScoreFile>): boolean =>
  file.format === "pdf";

/** The score types that have a score file, in the order of `scoreTypes`. */
export const scoreTypesOf = (
  files: readonly ScoreFile[],
): readonly ScoreType[] =>
  scoreTypes.filter((type) =>
    files.some(({ scoreType }) => scoreType === type),
  );

/** The score type to show first: the first one with a file that the score reader shows, or else the first one. */
export const firstScoreType = (
  files: readonly ScoreFile[],
): ScoreType | undefined =>
  scoreTypesOf(files.filter(isReadable))[0] ?? scoreTypesOf(files)[0];

/** The score type to show: the one the member picked, or else the first one. */
export const scoreTypeToShow = (
  files: readonly ScoreFile[],
  picked: ScoreType | undefined,
): ScoreType | undefined =>
  scoreTypesOf(files).find((type) => type === picked) ?? firstScoreType(files);

const extensionOf = (format: string): string =>
  format === "midi" ? "mid" : format;

/** The name of a downloaded score file, without the characters that an operating system refuses in a file name. */
export const scoreFileName = (
  { catalogNumber, title }: Readonly<{ catalogNumber: number; title: string }>,
  scoreTypeName: string,
  format: string,
): string =>
  `${catalogNumber} ${title} ${scoreTypeName}`.replace(
    /[\\/:*?"<>|\p{Cc}]/gu,
    "_",
  ) + `.${extensionOf(format)}`;
