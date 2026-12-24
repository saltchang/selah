import { cleaned } from "@selah/core/domain/fields";
import {
  resultTypes,
  type BpmRange,
  type ResultType,
  type SearchQuery,
} from "@selah/core/domain/search";

/** A search in the URL, without the parameters that have no value. A list repeats its parameter. */
export type SearchParams = Readonly<{
  q?: string;
  type?: ResultType;
  key?: readonly string[];
  /** Such as `60-90`, `60-` or `-90`. */
  bpm?: string;
  meter?: readonly string[];
  lang?: readonly string[];
  theme?: readonly string[];
  score?: readonly string[];
}>;

const textsOf = (value: unknown): readonly string[] => {
  const texts = [value]
    .flat()
    .filter((text) => typeof text === "string")
    .map(cleaned)
    .filter((text) => text !== "");
  return [...new Set(texts)];
};

const bpmOf = (text = ""): BpmRange | null => {
  const [, min = "", max = ""] = /^(\d*)-(\d*)$/.exec(text) ?? [];
  if (min === "" && max === "") return null;
  const end = (digits: string) => (digits === "" ? null : Number(digits));
  return { min: end(min), max: end(max) };
};

/** Reads a search from the parameters of a URL. The server checks the values of the lists. */
export const queryOf = (
  params: Readonly<Record<string, unknown>>,
): SearchQuery => {
  const [type] = textsOf(params["type"]);
  return {
    text: textsOf(params["q"])[0] ?? "",
    type: resultTypes.find((known) => known === type) ?? null,
    filters: {
      keys: textsOf(params["key"]),
      timeSignatures: textsOf(params["meter"]),
      languages: textsOf(params["lang"]),
      themes: textsOf(params["theme"]),
      scoreTypes: textsOf(params["score"]),
      bpm: bpmOf(textsOf(params["bpm"])[0]),
    },
  };
};

const listed = (name: keyof SearchParams, values: readonly string[]) =>
  values.length === 0 ? {} : { [name]: values };

export const paramsOf = ({
  text,
  type,
  filters,
}: SearchQuery): SearchParams => ({
  ...(text === "" ? {} : { q: text }),
  ...(type === null ? {} : { type }),
  ...listed("key", filters.keys),
  ...(filters.bpm === null
    ? {}
    : { bpm: `${filters.bpm.min ?? ""}-${filters.bpm.max ?? ""}` }),
  ...listed("meter", filters.timeSignatures),
  ...listed("lang", filters.languages),
  ...listed("theme", filters.themes),
  ...listed("score", filters.scoreTypes),
});

/** Reads the parameters of a URL as text. A parameter that repeats becomes a list. */
export const parseSearch = (
  search: string,
): Record<string, string | string[]> => {
  const params = new URLSearchParams(search);
  return Object.fromEntries(
    [...new Set(params.keys())].map((name) => {
      const values = params.getAll(name);
      return [name, values.length > 1 ? values : (values[0] ?? "")];
    }),
  );
};

type SearchValue = string | number | readonly string[];

export const stringifySearch = (
  search: Readonly<Record<string, SearchValue>>,
): string => {
  const params = new URLSearchParams(
    Object.entries(search).flatMap(
      ([name, values]: readonly [string, SearchValue]) =>
        [values].flat().map((value) => [name, String(value)]),
    ),
  ).toString();
  return params === "" ? "" : `?${params}`;
};
