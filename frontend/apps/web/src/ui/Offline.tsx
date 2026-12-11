import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { Result } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useState } from "react";
import { errors, LoadError } from "./errors";
import { ScoreFiles, type ScoreFileActions } from "./ScoreFiles";

export interface OfflineActions {
  readonly save: (work: MusicWorkSummary) => Promise<Result<null>>;
  readonly works: () => Promise<Result<readonly SavedMusicWork[]>>;
  /** Reads the versions and score files from the device; `upload` is `null`. */
  readonly scoreFiles: ScoreFileActions;
}

const queryKey = ["saved-music-works"];

const messages = {
  save: /*i18n*/ {
    id: "offline.save",
    message: "Save “{title}” to this device",
  },
  saved: /*i18n*/ {
    id: "offline.saved",
    message: "Saved “{title}” to this device.",
  },
  notSaved: /*i18n*/ {
    id: "offline.notSaved",
    message: "“{title}” is not available offline.",
  },
  title: /*i18n*/ { id: "offline.title", message: "Saved to this device" },
  scores: /*i18n*/ {
    id: "offline.scores",
    message: "Saved scores of “{title}”",
  },
};

type Saving = "saved" | "notSaved" | null;

export function SaveToDevice({
  work,
  save,
}: {
  readonly work: MusicWorkSummary;
  readonly save: OfflineActions["save"];
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const [saving, submit, pending] = useActionState(
    async (): Promise<Saving> => {
      const result = await save(work);
      if (!result.ok) return "notSaved";
      await queryClient.invalidateQueries({ queryKey });
      return "saved";
    },
    null,
  );
  const values = { title: work.title };

  return (
    <form action={submit}>
      <button type="submit" disabled={pending}>
        {_({ ...messages.save, values })}
      </button>
      {saving === "saved" && (
        <output>{_({ ...messages.saved, values })}</output>
      )}
      {saving === "notSaved" && (
        <p role="alert">{_({ ...messages.notSaved, values })}</p>
      )}
    </form>
  );
}

function SavedWork({
  saved: { work },
  scoreFiles,
}: {
  readonly saved: SavedMusicWork;
  readonly scoreFiles: ScoreFileActions;
}) {
  const { _ } = useLingui();
  const [showingScores, setShowingScores] = useState(false);

  return (
    <li>
      <span>{work.title}</span>{" "}
      <button
        type="button"
        aria-expanded={showingScores}
        onClick={() => setShowingScores((showing) => !showing)}
      >
        {_({ ...messages.scores, values: { title: work.title } })}
      </button>
      {showingScores && (
        <ScoreFiles
          musicWorkId={work.id}
          actions={scoreFiles}
          source="device"
        />
      )}
    </li>
  );
}

/** The works saved on the device, read only from the offline storage, so they open without a connection. */
export function SavedMusicWorks({
  offline,
}: {
  readonly offline: OfflineActions;
}) {
  const { _ } = useLingui();
  const query = useQuery({
    queryKey,
    // Drops the list once the section unmounts, so it never shows works that sign-out deleted from the device.
    gcTime: 0,
    queryFn: async () => {
      const result = await offline.works();
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
  });
  if (query.error instanceof LoadError)
    return <p role="alert">{_(errors[query.error.appError.kind])}</p>;
  if (!query.data?.length) return null;

  return (
    <section aria-labelledby="saved-music-works">
      <h2 id="saved-music-works">{_(messages.title)}</h2>
      <ul>
        {query.data.map((saved) => (
          <SavedWork
            key={saved.work.id}
            saved={saved}
            scoreFiles={offline.scoreFiles}
          />
        ))}
      </ul>
    </section>
  );
}
