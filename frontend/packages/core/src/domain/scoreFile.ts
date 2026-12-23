export const scoreTypes = ["staff", "numbered", "chord", "lead"] as const;

export type ScoreType = (typeof scoreTypes)[number];

/** The largest score file the server accepts, 50 MB. */
export const maxScoreFileBytes = 52_428_800;

export interface ScoreFile {
  readonly id: string;
  readonly scoreType: ScoreType;
  /** `pdf`, or a format this client does not know, which members download instead. */
  readonly format: string;
  readonly size: number;
}

/** The score reader shows only PDF score files. */
export const isReadable = (file: Readonly<ScoreFile>): boolean =>
  file.format === "pdf";
