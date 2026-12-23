import type { Version } from "./version";

/** What a server or an offline copy from before versions had these fields leaves out. */
export const undescribedVersion = {
  kind: "translation",
  language: null,
  key: null,
  timeSignature: null,
  bpm: null,
  copyright: null,
  lyrics: [],
  revision: 1,
} as const satisfies Partial<Version>;
