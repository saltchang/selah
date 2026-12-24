import { expect, test } from "vitest";
import { undescribedVersion } from "../domain/undescribedVersion";
import type { VersionDetails } from "../domain/version";
import {
  createVersion,
  deleteVersion,
  getVersion,
  updateVersion,
  type VersionWriter,
} from "./version";

const record: VersionDetails = {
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

const taken = { ok: false, error: { kind: "catalogNumberTaken" } } as const;

const recording = () => {
  const calls: unknown[] = [];
  const refuse =
    (name: string) =>
    (...call: readonly unknown[]) => {
      calls.push([name, ...call]);
      return Promise.resolve(taken);
    };
  const writer: VersionWriter = {
    create: refuse("create"),
    update: refuse("update"),
    delete: refuse("delete"),
  };
  return { writer, calls };
};

test("creates a version of a work with the idempotency key", async () => {
  const { writer, calls } = recording();
  const { revision: _, ...fields } = undescribedVersion;
  const version = { ...fields, catalogNumber: 8 };

  expect(await createVersion(writer)("w1", version, "k1")).toEqual(taken);
  expect(calls).toEqual([["create", "w1", version, "k1"]]);
});

test("updates a version at its revision and returns the writer's error", async () => {
  const { writer, calls } = recording();

  const result = await updateVersion(writer)(
    { id: "v1", revision: 3 },
    { catalogNumber: 8 },
  );

  expect(result).toEqual(taken);
  expect(calls).toEqual([
    ["update", { id: "v1", revision: 3 }, { catalogNumber: 8 }],
  ]);
});

test("deletes a version by its ID", async () => {
  const { writer, calls } = recording();

  expect(await deleteVersion(writer)("v1")).toEqual(taken);
  expect(calls).toEqual([["delete", "v1"]]);
});
