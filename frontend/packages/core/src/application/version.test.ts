import { expect, test } from "vitest";
import { undescribedVersion } from "../domain/undescribedVersion";
import type { VersionOfWork } from "../domain/version";
import { getVersion, updateVersion } from "./version";

const record: VersionOfWork = {
  work: { id: "w1", title: "Amazing Grace", versionCount: 1, revision: 1 },
  version: {
    ...undescribedVersion,
    id: "v1",
    catalogNumber: 7,
    scoreFiles: [],
  },
};

test("reads one version by its ID from the reader", async () => {
  const ids: string[] = [];
  const get = (id: string) => {
    ids.push(id);
    return Promise.resolve({ ok: true as const, value: record });
  };

  expect(await getVersion({ get })("v1")).toEqual({ ok: true, value: record });
  expect(ids).toEqual(["v1"]);
});

test("updates a version at its revision and returns the writer's error", async () => {
  const calls: unknown[] = [];
  const taken = { ok: false, error: { kind: "catalogNumberTaken" } } as const;
  const update = (...call: readonly unknown[]) => {
    calls.push(call);
    return Promise.resolve(taken);
  };

  const result = await updateVersion({ update })(
    { id: "v1", revision: 3 },
    { catalogNumber: 8 },
  );

  expect(result).toEqual(taken);
  expect(calls).toEqual([[{ id: "v1", revision: 3 }, { catalogNumber: 8 }]]);
});
