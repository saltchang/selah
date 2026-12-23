import { expect, test } from "vitest";
import { maxScoreFileBytes } from "../domain/scoreFile";
import { undescribedVersion } from "../domain/undescribedVersion";
import type { ScoreFileReader, ScoreFileWriter, Sized } from "./scoreFile";
import { listVersions, uploadScoreFile } from "./scoreFile";

const file = { id: "f1", scoreType: "staff", format: "pdf", size: 10 } as const;

test("reads the versions of the work from the reader", async () => {
  const ids: string[] = [];
  const versions = [
    { ...undescribedVersion, id: "v1", catalogNumber: 7, scoreFiles: [file] },
  ];
  const reader: ScoreFileReader = {
    versions: (id) => {
      ids.push(id);
      return Promise.resolve({ ok: true, value: versions });
    },
  };

  expect(await listVersions(reader)("w1")).toEqual({
    ok: true,
    value: versions,
  });
  expect(ids).toEqual(["w1"]);
});

const recordingWriter = () => {
  const uploads: unknown[] = [];
  const writer: ScoreFileWriter<Sized> = {
    upload: (versionId, scoreType, content) => {
      uploads.push([versionId, scoreType, content]);
      return Promise.resolve({ ok: true, value: file });
    },
  };
  return { uploads, writer };
};

test("uploads a file of at most 50 MB to the version", async () => {
  const { uploads, writer } = recordingWriter();
  const content = { size: maxScoreFileBytes };

  const result = await uploadScoreFile(writer)("v1", "staff", content);

  expect(result).toEqual({ ok: true, value: file });
  expect(uploads).toEqual([["v1", "staff", content]]);
});

test("rejects a file larger than 50 MB without sending it", async () => {
  const { uploads, writer } = recordingWriter();

  const result = await uploadScoreFile(writer)("v1", "staff", {
    size: maxScoreFileBytes + 1,
  });

  expect(result).toEqual({ ok: false, error: { kind: "invalid" } });
  expect(uploads).toEqual([]);
});
