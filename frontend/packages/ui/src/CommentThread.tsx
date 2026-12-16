import { useState } from "react";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import type { FieldText } from "./Field";
import { Form } from "./Form";
import { TextField } from "./TextField";

export type ThreadComment = Readonly<{
  id: string;
  author: string;
  /** The URL of the author's picture. */
  avatar?: string;
  /** The text after the author's name, such as the church and the time. */
  meta: string;
  body: string;
}>;

export type CommentThreadProps = Readonly<{
  /** The name of the thread for screen readers, which they read with each new comment. */
  "aria-label": string;
  /** The comments, oldest first. */
  comments: readonly ThreadComment[];
  /** The label, description and error message of the field for a new comment. The error shows for a blank comment. */
  field: Readonly<
    Omit<FieldText, "errorMessage"> & {
      placeholder?: string;
      errorMessage: string;
    }
  >;
  submitLabel: string;
  /** Called with the text of a new comment. The screen adds the comment to `comments`. */
  onSubmit: (body: string) => void;
  isDisabled?: boolean;
}>;

/**
 * A thread of comments and a field to write a new one. The thread is a live region, so a screen reader reads a
 * comment added to its end.
 */
export function CommentThread({
  "aria-label": label,
  comments,
  field,
  submitLabel,
  onSubmit,
  isDisabled = false,
}: CommentThreadProps) {
  const [body, setBody] = useState("");
  // Native validation stops a submit with a blank field before the action runs.
  const submit = () => {
    onSubmit(body.trim());
    setBody("");
  };
  return (
    <section className="flex flex-col gap-4 font-sans text-ink">
      <div role="log" aria-label={label}>
        <ol className="flex flex-col">
          {comments.map(({ id, author, avatar, meta, body: text }) => (
            <li
              key={id}
              className="flex gap-3 border-b border-line py-4 last:border-b-0"
            >
              <Avatar
                name={author}
                {...(avatar === undefined ? {} : { src: avatar })}
              />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-fs-md font-medium">{author}</span>
                  <span className="text-fs-2xs text-ink-mute">{meta}</span>
                </p>
                <p className="text-fs-sm text-pretty text-ink-soft">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <Form action={submit}>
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
        />
        <div className="flex justify-end">
          <Button type="submit" isDisabled={isDisabled}>
            {submitLabel}
          </Button>
        </div>
      </Form>
    </section>
  );
}
