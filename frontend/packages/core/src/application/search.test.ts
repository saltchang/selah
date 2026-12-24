import { expect, test, vi } from "vitest";
import { noFilters } from "../domain/search";
import { searchLibrary, type SearchReader } from "./search";

const page = { themes: [], people: [], items: [], nextCursor: null };

test("limits the results to a type only with a text", async () => {
  const search = vi.fn<SearchReader["search"]>(() =>
    Promise.resolve({ ok: true, value: page }),
  );
  const run = searchLibrary({ search, suggest: vi.fn(), filters: vi.fn() });
  const query = {
    text: "grace",
    type: "lyrics" as const,
    filters: { ...noFilters, keys: ["D"] },
  };

  await run(query, "c1");
  await run({ ...query, text: "" }, null);

  expect(search.mock.calls).toEqual([
    [query, "c1"],
    [{ ...query, text: "", type: null }, null],
  ]);
});
