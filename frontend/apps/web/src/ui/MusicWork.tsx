import { useLingui } from "@lingui/react";
import type {
  createMusicWork,
  deleteMusicWork,
  updateMusicWork,
} from "@selah/core/application/library";
import type {
  MusicWorkName,
  MusicWorkSummary,
} from "@selah/core/domain/library";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { useState } from "react";
import { MusicWorkLink } from "./MusicWorkLink";
import type { CurrentRole } from "./queries";
import { SaveToDevice, type OfflineActions } from "./Offline";
import {
  ScoreFiles,
  useScoreUpload,
  type ScoreFileActions,
} from "./ScoreFiles";

export type CreateMusicWork = ReturnType<typeof createMusicWork>;
export type RemoveMusicWork = ReturnType<typeof deleteMusicWork>;
export type UpdateMusicWork = ReturnType<typeof updateMusicWork>;

const messages = {
  versions: /*i18n*/ {
    id: "library.musicWorks.versions",
    message: "{count, plural, one {# version} other {# versions}}",
  },
  scores: /*i18n*/ {
    id: "library.musicWork.scores",
    message: "Scores of “{title}”",
  },
};

type WorkActions = Readonly<{
  role: CurrentRole;
  scoreFiles: ScoreFileActions;
  offline: OfflineActions;
}>;

/** Opens the scores of a listed work and saves the work to the device. */
export function MusicWorkActions({
  work,
  role,
  scoreFiles,
  offline,
}: Readonly<{ work: MusicWorkName }> & WorkActions) {
  const { _ } = useLingui();
  const [showingScores, setShowingScores] = useState(false);
  const upload = useScoreUpload({ role, scoreFiles });

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button
          variant="secondary"
          aria-expanded={showingScores}
          onPress={() => setShowingScores((showing) => !showing)}
        >
          {_({ ...messages.scores, values: { title: work.title } })}
        </Button>
      </div>
      <SaveToDevice work={work} offline={offline} />
      {showingScores && (
        <ScoreFiles
          musicWorkId={work.id}
          versions={scoreFiles.versions}
          upload={upload}
        />
      )}
    </div>
  );
}

/** A work in the list of all the works, which the search page shows without anything to search for. */
export function MusicWorkItem({
  work,
  ...actions
}: Readonly<{ work: MusicWorkSummary }> & WorkActions) {
  const { _ } = useLingui();

  return (
    <li>
      <Card>
        <div className="flex flex-col gap-3">
          <p className="font-sans text-fs-lg font-semibold wrap-anywhere text-ink">
            <MusicWorkLink work={work} under={{}} />{" "}
            <span className="text-fs-xs font-normal text-ink-mute">
              ·{" "}
              {_({
                ...messages.versions,
                values: { count: work.versionCount },
              })}
            </span>
          </p>
          <MusicWorkActions work={work} {...actions} />
        </div>
      </Card>
    </li>
  );
}
