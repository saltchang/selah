import { useLingui } from "@lingui/react";
import type {
  createMusicWork,
  updateMusicWork,
} from "@selah/core/application/library";
import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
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

function TitleField({
  id,
  defaultValue,
}: {
  readonly id: string;
  readonly defaultValue: string;
}) {
  const { _ } = useLingui();
  return (
    <>
      <label htmlFor={id}>{_(messages.title)}</label>{" "}
      <input
        id={id}
        name="title"
        maxLength={200}
        defaultValue={defaultValue}
        required
      />
    </>
  );
}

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
    <form action={submit} aria-labelledby="create-music-work">
      <h2 id="create-music-work">{_(messages.createTitle)}</h2>
      {attempt.failure && <p role="alert">{_(failures[attempt.failure])}</p>}
      {attempt.created && (
        <output>
          {_({ ...messages.created, values: { title: attempt.created } })}
        </output>
      )}
      <p>
        <TitleField id="new-title" defaultValue={attempt.title} />{" "}
        <button type="submit" disabled={pending}>
          {_(messages.create)}
        </button>
      </p>
    </form>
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
      const result = await update(work, title);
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
    <form
      action={submit}
      aria-label={_({ ...messages.edit, values: { title: work.title } })}
    >
      {attempt.failure && <p role="alert">{_(failures[attempt.failure])}</p>}
      <TitleField id={`title-${work.id}`} defaultValue={attempt.title} />{" "}
      <button type="submit" disabled={pending}>
        {_(messages.save)}
      </button>{" "}
      <button type="button" onClick={onDone}>
        {_(messages.cancel)}
      </button>
    </form>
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
      <span>
        {title} · {_({ ...messages.versions, values: { count: versionCount } })}
      </span>{" "}
      {editing ? (
        <EditTitleForm
          work={work}
          update={update}
          onDone={() => setEditing(false)}
          onChanged={onChanged}
          onStale={onStale}
        />
      ) : (
        <button type="button" onClick={() => setEditing(true)}>
          {_({ ...messages.edit, values: { title } })}
        </button>
      )}{" "}
      <button
        type="button"
        aria-expanded={showingScores}
        onClick={() => setShowingScores((showing) => !showing)}
      >
        {_({ ...messages.scores, values: { title } })}
      </button>
      <SaveToDevice work={work} save={save} />
      {showingScores && (
        <ScoreFiles musicWorkId={work.id} actions={scoreFiles} />
      )}
    </li>
  );
}
