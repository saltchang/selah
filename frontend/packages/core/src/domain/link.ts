import { cleaned } from "./fields";
import type { MusicWork } from "./library";

/** What a music work is about, such as `Grace`. */
export interface Theme {
  readonly id: string;
  readonly name: string;
}

/** A work that is related to another one. Each of the two lists the other. */
export type RelatedWork = Readonly<
  Pick<MusicWork, "id" | "title" | "subtitle">
>;

/** The USFM codes of the 66 books of the Protestant canon in its order, with the number of their chapters. */
const chapters = [
  ["GEN", 50],
  ["EXO", 40],
  ["LEV", 27],
  ["NUM", 36],
  ["DEU", 34],
  ["JOS", 24],
  ["JDG", 21],
  ["RUT", 4],
  ["1SA", 31],
  ["2SA", 24],
  ["1KI", 22],
  ["2KI", 25],
  ["1CH", 29],
  ["2CH", 36],
  ["EZR", 10],
  ["NEH", 13],
  ["EST", 10],
  ["JOB", 42],
  ["PSA", 150],
  ["PRO", 31],
  ["ECC", 12],
  ["SNG", 8],
  ["ISA", 66],
  ["JER", 52],
  ["LAM", 5],
  ["EZK", 48],
  ["DAN", 12],
  ["HOS", 14],
  ["JOL", 3],
  ["AMO", 9],
  ["OBA", 1],
  ["JON", 4],
  ["MIC", 7],
  ["NAM", 3],
  ["HAB", 3],
  ["ZEP", 3],
  ["HAG", 2],
  ["ZEC", 14],
  ["MAL", 4],
  ["MAT", 28],
  ["MRK", 16],
  ["LUK", 24],
  ["JHN", 21],
  ["ACT", 28],
  ["ROM", 16],
  ["1CO", 16],
  ["2CO", 13],
  ["GAL", 6],
  ["EPH", 6],
  ["PHP", 4],
  ["COL", 4],
  ["1TH", 5],
  ["2TH", 3],
  ["1TI", 6],
  ["2TI", 4],
  ["TIT", 3],
  ["PHM", 1],
  ["HEB", 13],
  ["JAS", 5],
  ["1PE", 5],
  ["2PE", 3],
  ["1JN", 5],
  ["2JN", 1],
  ["3JN", 1],
  ["JUD", 1],
  ["REV", 22],
] as const;

export type ScriptureBook = (typeof chapters)[number][0];

export const scriptureBooks: readonly ScriptureBook[] = chapters.map(
  ([book]) => book,
);

const chaptersOf = new Map<ScriptureBook, number>(chapters);

/** A range of one book. Without verses, it holds whole chapters. */
export interface ScripturePassage {
  readonly book: ScriptureBook;
  readonly startChapter: number;
  readonly startVerse: number | null;
  readonly endChapter: number;
  readonly endVerse: number | null;
}

export interface ScriptureReference extends ScripturePassage {
  readonly id: string;
}

export type PassageField = keyof ScripturePassage;

/** The first field that breaks a rule, and how: it does not exist, is before the start, or lacks a verse the other end has. */
export interface PassageProblem {
  readonly field: PassageField;
  readonly reason: "unknown" | "beforeStart" | "missing";
}

/** The verses of Psalm 119, the longest chapter. The server has the same limit for every chapter. */
const mostVerses = 176;

const themeNameMaxCharacters = 50;

/** The name of a theme without the spaces around it, or `null` when the server would refuse it. */
export const parseThemeName = (typed: string): string | null => {
  const name = cleaned(typed);
  const accepted =
    name !== "" &&
    Array.from(name).length <= themeNameMaxCharacters &&
    !/\p{Cc}/u.test(name);
  return accepted ? name : null;
};

const isWithin = (number: number, most: number): boolean =>
  Number.isInteger(number) && number >= 1 && number <= most;

type Ends = Omit<ScripturePassage, "book">;

const problemOf = (
  { startChapter, startVerse, endChapter, endVerse }: Ends,
  mostChapters: number,
): PassageProblem | null => {
  const problems: readonly (readonly [boolean, PassageProblem])[] = [
    [
      !isWithin(startChapter, mostChapters),
      { field: "startChapter", reason: "unknown" },
    ],
    [
      startVerse !== null && !isWithin(startVerse, mostVerses),
      { field: "startVerse", reason: "unknown" },
    ],
    [
      !isWithin(endChapter, mostChapters),
      { field: "endChapter", reason: "unknown" },
    ],
    [endChapter < startChapter, { field: "endChapter", reason: "beforeStart" }],
    [
      endVerse !== null && !isWithin(endVerse, mostVerses),
      { field: "endVerse", reason: "unknown" },
    ],
    [
      startVerse === null && endVerse !== null,
      { field: "startVerse", reason: "missing" },
    ],
    [
      startVerse !== null && endVerse === null,
      { field: "endVerse", reason: "missing" },
    ],
    [
      endChapter === startChapter && (endVerse ?? 0) < (startVerse ?? 0),
      { field: "endVerse", reason: "beforeStart" },
    ],
  ];
  return problems.find(([isBroken]) => isBroken)?.[1] ?? null;
};

/**
 * Checks what an editor typed by the rules of the server. Without an end chapter, the passage ends in the start chapter.
 * Without an end verse, a passage in one chapter ends at the start verse.
 */
export const parsePassage = (
  typed: Readonly<Record<PassageField, string>>,
):
  | { readonly ok: true; readonly value: ScripturePassage }
  | { readonly ok: false; readonly problem: PassageProblem } => {
  const book = scriptureBooks.find((code) => code === typed.book);
  if (book === undefined)
    return { ok: false, problem: { field: "book", reason: "unknown" } };
  const numberIn = (field: PassageField): number | null =>
    cleaned(typed[field]) === "" ? null : Number(cleaned(typed[field]));
  const startChapter = numberIn("startChapter") ?? Number.NaN;
  const startVerse = numberIn("startVerse");
  const endChapter = numberIn("endChapter") ?? startChapter;
  const sameChapterVerse = endChapter === startChapter ? startVerse : null;
  const ends = {
    startChapter,
    startVerse,
    endChapter,
    endVerse: numberIn("endVerse") ?? sameChapterVerse,
  };
  const problem = problemOf(ends, chaptersOf.get(book) ?? 0);
  return problem === null
    ? { ok: true, value: { book, ...ends } }
    : { ok: false, problem };
};

/** The chapters and verses of a passage, such as `2:8–9`, `1:1–2:3`, `23` or `1–2`. */
export const passageNumbers = ({
  startChapter,
  startVerse,
  endChapter,
  endVerse,
}: Readonly<Ends>): string => {
  const point = (chapter: number, verse: number | null) =>
    verse === null ? `${chapter}` : `${chapter}:${verse}`;
  const start = point(startChapter, startVerse);
  if (startChapter !== endChapter)
    return `${start}–${point(endChapter, endVerse)}`;
  return startVerse === endVerse ? start : `${start}–${endVerse}`;
};
