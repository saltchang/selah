import type { AppErrorKind, Result } from "@selah/core/application/result";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, useTransition } from "react";
import { errors, type Message } from "./errors";

export const deletionQuestion = /*i18n*/ {
  id: "library.delete.question",
  message: "Delete “{title}”?",
};

/** The deletion of the record on the screen. */
export type Deletion = Readonly<{
  /** The question that the member confirms. */
  question: string;
  /** What the deletion takes with it. */
  consequence: string;
  isDeleting: boolean;
  /** Why the last try failed. */
  failure: Message | null;
  onDelete: () => void;
}>;

/** Deletes the record on the screen, then leaves the screen with `onClose`. */
export const useDeletion = ({
  remove,
  onClose,
  forget,
  refresh,
  failures = {},
}: Readonly<{
  remove: () => Promise<Result<null>>;
  onClose: () => void;
  /** The queries of the record. */
  forget: readonly (readonly string[])[];
  /** The queries that show a part of the record. */
  refresh: readonly (readonly string[])[];
  failures?: Partial<Record<AppErrorKind, Message>>;
}>): Pick<Deletion, "isDeleting" | "failure" | "onDelete"> => {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<Message | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  // The screen shows the record until it closes, so reading the queries before that would show that it is gone.
  const onLeave = useRef<(() => void) | null>(null);
  useEffect(() => () => onLeave.current?.(), []);
  return {
    isDeleting,
    failure,
    onDelete: () => {
      setFailure(null);
      startDeleting(async () => {
        const result = await remove();
        if (!result.ok) {
          const { kind } = result.error;
          setFailure(failures[kind] ?? errors[kind]);
          return;
        }
        onLeave.current = () => {
          for (const queryKey of forget)
            queryClient.removeQueries({ queryKey });
          for (const queryKey of refresh)
            void queryClient.invalidateQueries({ queryKey });
        };
        onClose();
      });
    },
  };
};
