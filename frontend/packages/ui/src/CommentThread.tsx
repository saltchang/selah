import { useState } from "react";
import { Avatar } from "./Avatar";
import { Button, type ButtonProps } from "./Button";
import type { Content } from "./content";
import type { FieldText } from "./Field";
import { Form } from "./Form";
import { Icon, type IconProps } from "./Icon";
import { TextField } from "./TextField";

export type ThreadComment = Readonly<{
  id: string;
  author: string;
  /** The URL of the author's picture. */
  avatar?: string;
  /** The text after the author's name, such as the church and the time. */
  meta: string;
  body: string;
  /** The Buttons under the comment, such as those that edit and delete it. */
  actions?: Content;
}>;

/** A change that the thread records between the comments, such as who closed a report. */
export type ThreadRecord = Readonly<{
  id: string;
  icon: IconProps["icon"];
  /** The color of the icon: `success` for a closed report, `gold` for a reopened one. @default 'neutral' */
  tone?: "neutral" | "gold" | "success";
  text: Content;
  /** The time as text, such as "2 days ago". */
  meta: string;
}>;

export type CommentThreadProps = Readonly<{
  /** The name of the thread for screen readers, which they read with each new comment. */
  "aria-label": string;
  /** The comments and records: oldest first, or newest first when the field is at the start. */
  comments: readonly (ThreadComment | ThreadRecord)[];
  /** The label, description and error message of the field for a new comment. The error shows for a blank comment. */
  field: Readonly<
    Omit<FieldText, "errorMessage"> & {
      placeholder?: string;
      errorMessage: string;
    }
  >;
  submitLabel: string;
  /** @default 'primary' */
  submitVariant?: Extract<ButtonProps["variant"], "primary" | "secondary">;
  /** An icon before the text of the submit button. */
  submitIcon?: IconProps["icon"];
  /** The text beside the submit button that names the shortcut, such as "⌘/Ctrl + Enter to send". */
  submitHint?: string;
  /** Where the field for a new comment is. @default 'end' */
  fieldPosition?: "start" | "end";
  /** Called with the text of a new comment. The screen adds the comment to `comments`. */
  onSubmit: (body: string) => void;
  isDisabled?: boolean;
}>;

type KeyDown = Readonly<{
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  nativeEvent: Readonly<{ isComposing: boolean }>;
  currentTarget: Readonly<{ closest: (selector: "form") => Submittable }>;
  continuePropagation: () => void;
}>;
type Submittable = Readonly<{ requestSubmit: () => void }> | null;

// Enter also ends a word in an input method, and that Enter does not send the comment.
const submitOnShortcut = (event: KeyDown) => {
  // Without this, React Aria keeps keys such as Escape from a Dialog around the field.
  event.continuePropagation();
  if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
  if (!event.nativeEvent.isComposing)
    event.currentTarget.closest("form")?.requestSubmit();
};

function Entry(entry: ThreadComment | ThreadRecord) {
  if ("icon" in entry)
    return (
      <li className="selah-comment" data-kind="record">
        <span
          className="selah-comment-icon"
          data-tone={entry.tone ?? "neutral"}
        >
          <Icon icon={entry.icon} size="xsmall" />
        </span>
        <div className="selah-comment-content">
          <p className="selah-comment-text">{entry.text}</p>
          <p className="selah-comment-meta">{entry.meta}</p>
        </div>
      </li>
    );
  const { author, avatar, meta, body, actions } = entry;
  return (
    <li className="selah-comment">
      <Avatar
        name={author}
        {...(avatar === undefined ? {} : { src: avatar })}
      />
      <div className="selah-comment-content">
        <p className="selah-comment-heading">
          <span className="selah-comment-author">{author}</span>
          <span className="selah-comment-meta">{meta}</span>
        </p>
        <p className="selah-comment-text">{body}</p>
        {actions === undefined ? null : (
          <div className="selah-comment-actions">{actions}</div>
        )}
      </div>
    </li>
  );
}

/**
 * A thread of comments and a field to write a new one. Command or Control with Enter sends the comment. The thread is a
 * live region, so a screen reader reads a comment added to its end.
 */
export function CommentThread({
  "aria-label": label,
  comments,
  field,
  submitLabel,
  submitVariant = "primary",
  submitIcon,
  submitHint,
  fieldPosition = "end",
  onSubmit,
  isDisabled = false,
}: CommentThreadProps) {
  const [body, setBody] = useState("");
  // Native validation stops a submit with a blank field before the action runs.
  const submit = () => {
    onSubmit(body.trim());
    setBody("");
  };
  const thread = (
    <div key="thread" role="log" aria-label={label}>
      <ol className="selah-comment-list">
        {comments.map((entry) => (
          <Entry key={entry.id} {...entry} />
        ))}
      </ol>
    </div>
  );
  const form = (
    <Form key="form" action={submit}>
      <TextField
        {...field}
        multiline
        isRequired
        validate={(value: string) =>
          value.trim() === "" ? field.errorMessage : null
        }
        isDisabled={isDisabled}
        value={body}
        onChange={setBody}
        onKeyDown={submitOnShortcut}
      />
      <div className="selah-comment-submit">
        {submitHint === undefined ? null : (
          <span className="selah-comment-hint">{submitHint}</span>
        )}
        <Button type="submit" variant={submitVariant} isDisabled={isDisabled}>
          <>
            {submitIcon === undefined ? null : (
              <Icon icon={submitIcon} size="xsmall" />
            )}
            {submitLabel}
          </>
        </Button>
      </div>
    </Form>
  );
  return (
    <section className="selah-comment-thread">
      {fieldPosition === "start" ? [form, thread] : [thread, form]}
    </section>
  );
}
