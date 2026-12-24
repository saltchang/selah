import { scoreTypes, type ScoreType } from "@selah/core/domain/scoreFile";

/** What the member has on view in a score. */
export type ScorePlace = Readonly<{
  type?: ScoreType | undefined;
  /** Counting from 1. */
  page?: number | undefined;
}>;

/** The place in the parameters of a URL, without the values it does not know. */
export const scorePlaceOf = (
  params: Readonly<Record<string, unknown>>,
): ScorePlace => {
  const type = scoreTypes.find((known) => known === params["type"]);
  const page = Number(params["page"]);
  return {
    ...(type !== undefined && { type }),
    ...(Number.isSafeInteger(page) && page > 0 && { page }),
  };
};
