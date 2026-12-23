import type { MusicWorkSummary } from "../domain/library";
import type {
  RelatedWork,
  ScripturePassage,
  ScriptureReference,
  Theme,
} from "../domain/link";
import type { Page } from "./library";
import type { Result } from "./result";

/** Each read of a work fails with `notFound` when no work has the ID. */
export interface WorkLinkReader {
  /** Every theme, in the order of their names. */
  readonly themes: () => Promise<Result<readonly Theme[]>>;
  /** The works that have the theme with the name, in any letter case. */
  readonly worksWithTheme: (
    name: string,
    cursor: string | null,
  ) => Promise<Result<Page<MusicWorkSummary>>>;
  readonly themesOf: (workId: string) => Promise<Result<readonly Theme[]>>;
  readonly referencesOf: (
    workId: string,
  ) => Promise<Result<readonly ScriptureReference[]>>;
  readonly relatedTo: (
    workId: string,
  ) => Promise<Result<readonly RelatedWork[]>>;
}

/** Adding what a work already has, and removing what it does not have, change nothing. */
export interface WorkLinkWriter {
  /** Creates the theme when none has the name. */
  readonly addTheme: (workId: string, name: string) => Promise<Result<Theme>>;
  readonly removeTheme: (
    workId: string,
    themeId: string,
  ) => Promise<Result<null>>;
  readonly addReference: (
    workId: string,
    passage: ScripturePassage,
  ) => Promise<Result<ScriptureReference>>;
  readonly removeReference: (
    workId: string,
    referenceId: string,
  ) => Promise<Result<null>>;
  /** Fails with `invalid` when both IDs are the same. */
  readonly relate: (
    workId: string,
    otherId: string,
  ) => Promise<Result<RelatedWork>>;
  readonly unrelate: (workId: string, otherId: string) => Promise<Result<null>>;
}
