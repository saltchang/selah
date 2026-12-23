import { useLingui } from "@lingui/react";
import type {
  createMusicWork,
  deleteMusicWork,
  updateMusicWork,
} from "@selah/core/application/library";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { useState } from "react";
import { MusicWorkLink } from "./MusicWorkLink";
import type { Listed } from "./recordLink";
import { SaveToDevice, type OfflineActions } from "./Offline";
import { ScoreFiles, type ScoreFileActions } from "./ScoreFiles";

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

export function MusicWorkItem({
  work,
  scoreFiles,
  offline,
  under,
}: {
  readonly work: MusicWorkSummary;
  readonly scoreFiles: ScoreFileActions;
  readonly offline: OfflineActions;
  /** What the page lists. Absent in the list of all the works. */
  readonly under?: Listed;
}) {
  const { _ } = useLingui();
  const [showingScores, setShowingScores] = useState(false);
  const { id, title, versionCount } = work;

  return (
    <li>
      <Card>
        <div className="flex flex-col gap-3">
          <p className="font-sans text-fs-lg font-semibold wrap-anywhere text-ink">
            <MusicWorkLink work={work} under={under} />{" "}
            <span className="text-fs-xs font-normal text-ink-mute">
              · {_({ ...messages.versions, values: { count: versionCount } })}
            </span>
          </p>
          <div>
            <Button
              variant="secondary"
              aria-expanded={showingScores}
              onPress={() => setShowingScores((showing) => !showing)}
            >
              {_({ ...messages.scores, values: { title } })}
            </Button>
          </div>
          <SaveToDevice work={work} offline={offline} />
          {showingScores && (
            <ScoreFiles musicWorkId={id} actions={scoreFiles} />
          )}
        </div>
      </Card>
    </li>
  );
}
