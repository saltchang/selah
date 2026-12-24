import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { Result } from "@selah/core/application/result";
import type { MusicWorkName } from "@selah/core/domain/library";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useActionState, useState } from "react";
import { errors, LoadError } from "./errors";
import { MusicWorkLink } from "./MusicWorkLink";
import { savedMusicWorksQuery, type ListVersions } from "./queries";

// It is large, and the home page needs it only once the member opens the saved scores.
const ScoreFiles = lazy(async () => ({
  default: (await import("./ScoreFiles")).ScoreFiles,
}));

export interface OfflineActions {
  readonly save: (work: MusicWorkName) => Promise<Result<null>>;
  readonly works: () => Promise<Result<readonly SavedMusicWork[]>>;
  /** Reads the versions of a work from the device. */
  readonly versions: ListVersions;
}

export const notSavedMessage = /*i18n*/ {
  id: "offline.notSaved",
  message: "“{title}” is not available offline.",
};

const messages = {
  save: /*i18n*/ {
    id: "offline.save",
    message: "Save “{title}” to this device",
  },
  saved: /*i18n*/ {
    id: "offline.saved",
    message: "Saved “{title}” to this device.",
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
  offline,
}: {
  readonly work: MusicWorkName;
  readonly offline: OfflineActions;
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const [saving, submit, pending] = useActionState(
    async (): Promise<Saving> => {
      const result = await offline.save(work);
      if (!result.ok) return "notSaved";
      await queryClient.invalidateQueries(savedMusicWorksQuery(offline.works));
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
        <Banner tone="danger">{_({ ...notSavedMessage, values })}</Banner>
      )}
    </form>
  );
}

function SavedWork({
  saved: { work },
  versions,
}: {
  readonly saved: SavedMusicWork;
  readonly versions: ListVersions;
}) {
  const { _ } = useLingui();
  const [showingScores, setShowingScores] = useState(false);

  return (
    <li>
      <Card>
        <div className="flex flex-col gap-3">
          <p className="font-sans text-fs-lg font-semibold wrap-anywhere text-ink">
            <MusicWorkLink work={work} />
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
            <Suspense>
              <ScoreFiles
                musicWorkId={work.id}
                versions={versions}
                upload={null}
                source="device"
              />
            </Suspense>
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
  const query = useQuery(savedMusicWorksQuery(offline.works));
  if (query.error instanceof LoadError)
    return (
      <StateView state="error" title={_(errors[query.error.appError.kind])} />
    );
  if (!query.data?.length) return null;

  return (
    <section aria-label={_(messages.title)} className="flex flex-col gap-3">
      <SectionHeading title={_(messages.title)} />
      <ul className="flex flex-col gap-3">
        {query.data.map((saved) => (
          <SavedWork
            key={saved.work.id}
            saved={saved}
            versions={offline.versions}
          />
        ))}
      </ul>
    </section>
  );
}
