import { useLingui } from "@lingui/react";
import { changedFields } from "@selah/core/domain/fields";
import {
  parseMusicWorkFields,
  type MusicWork,
  type MusicWorkFields,
} from "@selah/core/domain/library";
import type { DetailEdit } from "@selah/ui/DetailLayout";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useTransition } from "react";
import type { UpdateMusicWork } from "./MusicWork";
import { draftOf, hasChanges, rejected, type Draft } from "./MusicWorkFields";
import { musicWorkKey, musicWorksKey } from "./queries";

const messages = {
  save: /*i18n*/ { id: "library.updateMusicWork.save", message: "Save" },
  unsaved: /*i18n*/ {
    id: "library.updateMusicWork.unsaved",
    message: "Changes not saved",
  },
  saving: /*i18n*/ {
    id: "library.updateMusicWork.saving",
    message: "Saving…",
  },
  unchanged: /*i18n*/ {
    id: "library.updateMusicWork.unchanged",
    message: "No changes yet",
  },
  discardTitle: /*i18n*/ {
    id: "library.updateMusicWork.discardTitle",
    message: "Discard the changes?",
  },
  discardMessage: /*i18n*/ {
    id: "library.updateMusicWork.discardMessage",
    message: "The changes that are not saved will be lost.",
  },
  discard: /*i18n*/ {
    id: "library.updateMusicWork.discard",
    message: "Discard",
  },
  keep: /*i18n*/ {
    id: "library.updateMusicWork.keep",
    message: "Keep editing",
  },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
};

/** The labels of the question that confirms discarding the changes. */
export const useDiscardLabels = () => {
  const { _ } = useLingui();
  return {
    discardTitle: _(messages.discardTitle),
    discardMessage: _(messages.discardMessage),
    discardLabel: _(messages.discard),
    keepLabel: _(messages.keep),
  };
};

/** The edit of one work: the draft, its save, and the edit bar of DetailLayout. */
export const useMusicWorkEdit = (update: UpdateMusicWork) => {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const discardLabels = useDiscardLabels();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [edited, setEdited] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const isChanged = draft !== null && hasChanges(draft);

  const change = (next: (draft: Draft) => Draft) =>
    setDraft((latest) => latest && next(latest));
  const stop = () => {
    setDraft(null);
    setEdited(true);
  };
  const refreshList = () =>
    void queryClient.invalidateQueries({ queryKey: musicWorksKey });
  const replaceOlderReads = async (saved: MusicWork) => {
    const queryKey = musicWorkKey(saved.id);
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, saved);
  };
  const save = (current: Draft) => {
    const parsed = parseMusicWorkFields(current.typed);
    if (!parsed.ok) {
      setDraft(rejected(current, parsed.invalid));
      return;
    }
    const changed = changedFields<MusicWorkFields>(current.work, parsed.value);
    if (Object.keys(changed).length === 0) {
      stop();
      return;
    }
    change((latest) => ({ ...latest, failure: null }));
    startSaving(async () => {
      const result = await update(current.work, changed);
      if (!result.ok) {
        change((latest) => ({ ...latest, failure: result.error.kind }));
        return;
      }
      await replaceOlderReads(result.value);
      refreshList();
      stop();
    });
  };
  const unsaved = isChanged ? messages.unsaved : messages.unchanged;
  const bar = (current: Draft): DetailEdit => ({
    ...discardLabels,
    status: _(isSaving ? messages.saving : unsaved),
    cancelLabel: _(messages.cancel),
    doneLabel: _(messages.save),
    onDone: () => save(current),
    isSaving,
    isDoneDisabled: current.failure === "conflict",
    hasChanges: isChanged,
    onDiscard: stop,
  });

  return {
    draft,
    change,
    isChanged,
    isSaving,
    /** True once the member left an edit. */
    edited,
    start: (work: MusicWork) => setDraft(draftOf(work)),
    /** Leaves the edit and reads the work and the list again. */
    reload: () => {
      stop();
      refreshList();
      if (draft !== null)
        void queryClient.invalidateQueries({
          queryKey: musicWorkKey(draft.work.id),
        });
    },
    bar: draft === null ? undefined : bar(draft),
  };
};
