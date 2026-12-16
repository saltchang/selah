import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { Result } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useState } from "react";
import { errors, LoadError } from "./errors";
import { cardListStyle } from "./layout";
import { ScoreFiles, type ScoreFileActions } from "./ScoreFiles";

export interface OfflineActions {
  readonly save: (work: MusicWorkSummary) => Promise<Result<null>>;
  readonly works: () => Promise<Result<readonly SavedMusicWork[]>>;
  /** Reads the versions and score files from the device. */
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
    <form action={submit} className="flex flex-col items-start gap-3">
      <Button variant="ghost" type="submit" isDisabled={pending}>
        {_({ ...messages.save, values })}
      </Button>
      {saving === "saved" && (
        <Banner>{_({ ...messages.saved, values })}</Banner>
      )}
      {saving === "notSaved" && (
        <Banner tone="danger">{_({ ...messages.notSaved, values })}</Banner>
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
      <Card>
        <div className="flex flex-col gap-3">
          <p className="font-sans text-fs-lg font-semibold text-ink">
            {work.title}
          </p>
          <div>
            <Button
              variant="secondary"
              aria-expanded={showingScores}
              onPress={() => setShowingScores((showing) => !showing)}
            >
              {_({ ...messages.scores, values: { title: work.title } })}
            </Button>
          </div>
          {showingScores && (
            <ScoreFiles
              musicWorkId={work.id}
              actions={scoreFiles}
              source="device"
            />
          )}
        </div>
      </Card>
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
    return (
      <StateView state="error" title={_(errors[query.error.appError.kind])} />
    );
  if (!query.data?.length) return null;

  return (
    <section aria-label={_(messages.title)} className="flex flex-col gap-3">
      <SectionHeading title={_(messages.title)} />
      <ul className={cardListStyle}>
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
