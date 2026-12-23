import { useLingui } from "@lingui/react";
import type {
  createMusicWork,
  updateMusicWork,
} from "@selah/core/application/library";
import type { AppErrorKind } from "@selah/core/application/result";
import type {
  MusicWorkName,
  MusicWorkSummary,
} from "@selah/core/domain/library";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { Form } from "@selah/ui/Form";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { TextField } from "@selah/ui/TextField";
import { useActionState, useState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";
import { fieldLabels, invalidTitle } from "./musicWorkLabels";
import { MusicWorkLink } from "./MusicWorkLink";
import { SaveToDevice, type OfflineActions } from "./Offline";
import { ScoreFiles, type ScoreFileActions } from "./ScoreFiles";

export type CreateMusicWork = ReturnType<typeof createMusicWork>;
export type UpdateMusicWork = ReturnType<typeof updateMusicWork>;

const messages = {
  createTitle: /*i18n*/ {
    id: "library.createMusicWork.title",
    message: "New music work",
  },
  create: /*i18n*/ { id: "library.createMusicWork.submit", message: "Create" },
  created: /*i18n*/ {
    id: "library.createMusicWork.created",
    message: "Created “{title}”.",
  },
  versions: /*i18n*/ {
    id: "library.musicWorks.versions",
    message: "{count, plural, one {# version} other {# versions}}",
  },
  scores: /*i18n*/ {
    id: "library.musicWork.scores",
    message: "Scores of “{title}”",
  },
};

const failures: Record<AppErrorKind, Message> = {
  ...errors,
  invalid: invalidTitle,
};

interface Attempt {
  readonly title: string;
  readonly failure: AppErrorKind | null;
  readonly created?: string;
}

const firstAttempt: Attempt = { title: "", failure: null };

function TitleField({ defaultValue }: { readonly defaultValue: string }) {
  const { _ } = useLingui();
  return (
    <div className="min-w-0 flex-1 basis-56">
      <TextField
        label={_(fieldLabels.title)}
        name="title"
        maxLength={200}
        defaultValue={defaultValue}
        isRequired
      />
    </div>
  );
}

const formRow = "flex flex-wrap items-end gap-3";

export function CreateMusicWorkForm({
  create,
  onCreated,
}: {
  readonly create: CreateMusicWork;
  readonly onCreated: (work: MusicWorkSummary) => void;
}) {
  const { _ } = useLingui();
  // The key stays the same until the work is created, so a retry after a lost response creates no second work.
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [attempt, submit, pending] = useActionState(
    async (_previous: Attempt, form: Readonly<FormData>): Promise<Attempt> => {
      const title = textOf(form, "title");
      const result = await create(title, idempotencyKey);
      if (!result.ok) return { title, failure: result.error.kind };
      setIdempotencyKey(crypto.randomUUID());
      onCreated(result.value);
      return { ...firstAttempt, created: result.value.title };
    },
    firstAttempt,
  );

  return (
    <Card>
      <Form action={submit} aria-label={_(messages.createTitle)}>
        <SectionHeading title={_(messages.createTitle)} />
        {attempt.failure && (
          <Banner tone="danger">{_(failures[attempt.failure])}</Banner>
        )}
        {attempt.created === undefined ? null : (
          <Banner>
            {_({ ...messages.created, values: { title: attempt.created } })}
          </Banner>
        )}
        <div className={formRow}>
          <TitleField defaultValue={attempt.title} />
          <Button type="submit" isDisabled={pending}>
            {_(messages.create)}
          </Button>
        </div>
      </Form>
    </Card>
  );
}

type WorkActions = Readonly<{
  scoreFiles: ScoreFileActions;
  offline: OfflineActions;
}>;

/** Opens the scores of a listed work and saves the work to the device. */
export function MusicWorkActions({
  work,
  scoreFiles,
  offline,
}: Readonly<{ work: MusicWorkName }> & WorkActions) {
  const { _ } = useLingui();
  const [showingScores, setShowingScores] = useState(false);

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
        <ScoreFiles musicWorkId={work.id} actions={scoreFiles} />
      )}
    </div>
  );
}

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
            <MusicWorkLink work={work} />{" "}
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
