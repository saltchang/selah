import { useLingui } from "@lingui/react";
import type {
  createMusicWork,
  updateMusicWork,
} from "@selah/core/application/library";
import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { Form } from "@selah/ui/Form";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { TextField } from "@selah/ui/TextField";
import { useActionState, useState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";
import { SaveToDevice, type OfflineActions } from "./Offline";
import { ScoreFiles, type ScoreFileActions } from "./ScoreFiles";

export type CreateMusicWork = ReturnType<typeof createMusicWork>;
export type UpdateMusicWork = ReturnType<typeof updateMusicWork>;

const messages = {
  createTitle: /*i18n*/ {
    id: "library.createMusicWork.title",
    message: "New music work",
  },
  title: /*i18n*/ { id: "library.musicWork.title", message: "Title" },
  create: /*i18n*/ { id: "library.createMusicWork.submit", message: "Create" },
  created: /*i18n*/ {
    id: "library.createMusicWork.created",
    message: "Created “{title}”.",
  },
  versions: /*i18n*/ {
    id: "library.musicWorks.versions",
    message: "{count, plural, one {# version} other {# versions}}",
  },
  edit: /*i18n*/ {
    id: "library.updateMusicWork.edit",
    message: "Edit “{title}”",
  },
  scores: /*i18n*/ {
    id: "library.musicWork.scores",
    message: "Scores of “{title}”",
  },
  save: /*i18n*/ { id: "library.updateMusicWork.save", message: "Save" },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  invalidTitle: /*i18n*/ {
    id: "library.musicWork.invalidTitle",
    message: "Enter a title of 1 to 200 characters.",
  },
};

const failures: Record<AppErrorKind, Message> = {
  ...errors,
  invalid: messages.invalidTitle,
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
        label={_(messages.title)}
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

function EditTitleForm({
  work,
  update,
  onDone,
  onChanged,
  onStale,
}: {
  readonly work: MusicWorkSummary;
  readonly update: UpdateMusicWork;
  readonly onDone: () => void;
  readonly onChanged: (work: MusicWorkSummary) => void;
  /** Reloads the work and resolves to the reason it could not, or `null`. */
  readonly onStale: () => Promise<AppErrorKind | null>;
}) {
  const { _ } = useLingui();
  const [attempt, submit, pending] = useActionState(
    async (_previous: Attempt, form: Readonly<FormData>): Promise<Attempt> => {
      const title = textOf(form, "title");
      const result = await update(work, { title });
      if (!result.ok && result.error.kind === "conflict")
        return { title, failure: (await onStale()) ?? "conflict" };
      if (!result.ok) return { title, failure: result.error.kind };
      onChanged(result.value);
      onDone();
      return firstAttempt;
    },
    { title: work.title, failure: null },
  );

  return (
    <Form
      action={submit}
      aria-label={_({ ...messages.edit, values: { title: work.title } })}
    >
      {attempt.failure && (
        <Banner tone="danger">{_(failures[attempt.failure])}</Banner>
      )}
      <div className={formRow}>
        <TitleField defaultValue={attempt.title} />
        <div className="flex gap-2">
          <Button type="submit" isDisabled={pending}>
            {_(messages.save)}
          </Button>
          <Button variant="ghost" onPress={onDone}>
            {_(messages.cancel)}
          </Button>
        </div>
      </div>
    </Form>
  );
}

export function MusicWorkItem({
  work,
  update,
  scoreFiles,
  save,
  onChanged,
  onStale,
}: {
  readonly work: MusicWorkSummary;
  readonly update: UpdateMusicWork;
  readonly scoreFiles: ScoreFileActions;
  readonly save: OfflineActions["save"];
  readonly onChanged: (work: MusicWorkSummary) => void;
  readonly onStale: () => Promise<AppErrorKind | null>;
}) {
  const { _ } = useLingui();
  const [editing, setEditing] = useState(false);
  const [showingScores, setShowingScores] = useState(false);
  const { title, versionCount } = work;

  return (
    <li>
      <Card>
        <div className="flex flex-col gap-3">
          <p className="font-sans text-fs-lg font-semibold text-ink">
            {title}{" "}
            <span className="text-fs-xs font-normal text-ink-mute">
              · {_({ ...messages.versions, values: { count: versionCount } })}
            </span>
          </p>
          {editing ? (
            <EditTitleForm
              work={work}
              update={update}
              onDone={() => setEditing(false)}
              onChanged={onChanged}
              onStale={onStale}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {editing ? null : (
              <Button variant="secondary" onPress={() => setEditing(true)}>
                {_({ ...messages.edit, values: { title } })}
              </Button>
            )}
            <Button
              variant="secondary"
              aria-expanded={showingScores}
              onPress={() => setShowingScores((showing) => !showing)}
            >
              {_({ ...messages.scores, values: { title } })}
            </Button>
          </div>
          <SaveToDevice work={work} save={save} />
          {showingScores && (
            <ScoreFiles musicWorkId={work.id} actions={scoreFiles} />
          )}
        </div>
      </Card>
    </li>
  );
}
