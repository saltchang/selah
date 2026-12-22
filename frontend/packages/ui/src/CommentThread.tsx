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
    <section className="selah-comment-thread">
      <div role="log" aria-label={label}>
        <ol className="selah-comment-list">
          {comments.map(({ id, author, avatar, meta, body: text }) => (
            <li key={id} className="selah-comment">
              <Avatar
                name={author}
                {...(avatar === undefined ? {} : { src: avatar })}
              />
              <div className="selah-comment-content">
                <p className="selah-comment-heading">
                  <span className="selah-comment-author">{author}</span>
                  <span className="selah-comment-meta">{meta}</span>
                </p>
                <p className="selah-comment-text">{text}</p>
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
        <div className="selah-comment-actions">
          <Button type="submit" isDisabled={isDisabled}>
            {submitLabel}
          </Button>
        </div>
      </Form>
    </section>
  );
}
