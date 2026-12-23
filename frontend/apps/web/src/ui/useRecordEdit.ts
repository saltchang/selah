import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import { changedFields } from "@selah/core/domain/fields";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useTransition } from "react";
import { searchKey } from "./queries";
import {
  draftOf,
  failed,
  rejected,
  sameTyped,
  type Draft,
  type FieldOf,
  type Typed,
} from "./recordDraft";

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

/** What an edit needs to know about a kind of record, such as a work or a version. */
export interface EditableRecord<Kept, Fields extends object> {
  readonly fieldsOf: (record: Kept) => Fields;
  readonly typedOf: (fields: Fields) => Typed<FieldOf<Fields>>;
  readonly parse: (
    typed: Typed<FieldOf<Fields>>,
  ) =>
    | { readonly ok: true; readonly value: Fields }
    | { readonly ok: false; readonly invalid: readonly FieldOf<Fields>[] };
  /** The field that is the reason of a failed save, which the form then shows beside the field. */
  readonly refusedField?: (kind: AppErrorKind) => FieldOf<Fields> | undefined;
  /** The query of the record, and the lists that show a part of it. */
  readonly queryKey: (record: Kept) => readonly string[];
  readonly listsKey: readonly string[];
}

/** Puts what an edit saved in place of what the client read before. */
const useSavedReads = <Kept, Fields extends object>({
  queryKey,
  listsKey,
}: Pick<EditableRecord<Kept, Fields>, "queryKey" | "listsKey">) => {
  const queryClient = useQueryClient();
  const refreshLists = () => {
    void queryClient.invalidateQueries({ queryKey: listsKey });
    void queryClient.invalidateQueries({ queryKey: searchKey });
  };
  return {
    replace: async (saved: Kept) => {
      await queryClient.cancelQueries({ queryKey: queryKey(saved) });
      queryClient.setQueryData(queryKey(saved), saved);
      refreshLists();
    },
    refresh: (record: Kept) => {
      refreshLists();
      void queryClient.invalidateQueries({ queryKey: queryKey(record) });
    },
  };
};

/** The parts of the edit bar that are the same for each draft. */
const useEditBar = (isChanged: boolean, isSaving: boolean) => {
  const { _ } = useLingui();
  const unsaved = isChanged ? messages.unsaved : messages.unchanged;
  return {
    ...useDiscardLabels(),
    status: _(isSaving ? messages.saving : unsaved),
    cancelLabel: _(messages.cancel),
    doneLabel: _(messages.save),
    isSaving,
    hasChanges: isChanged,
  };
};

/** The edit of one record: the draft, its save, and the edit bar of DetailLayout. */
export const useRecordEdit = <Kept, Fields extends object>(
  {
    fieldsOf,
    typedOf,
    parse,
    refusedField,
    ...keys
  }: EditableRecord<Kept, Fields>,
  update: (record: Kept, change: Partial<Fields>) => Promise<Result<Kept>>,
) => {
  type EditDraft = Draft<Kept, FieldOf<Fields>>;
  const reads = useSavedReads(keys);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [edited, setEdited] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const isChanged =
    draft !== null && !sameTyped(draft.typed, typedOf(fieldsOf(draft.record)));
  const bar = useEditBar(isChanged, isSaving);

  const change = (next: (draft: EditDraft) => EditDraft) =>
    setDraft((latest) => latest && next(latest));
  const stop = () => {
    setDraft(null);
    setEdited(true);
  };
  const save = (current: EditDraft) => {
    const parsed = parse(current.typed);
    if (!parsed.ok) {
      setDraft(rejected(current, parsed.invalid, "invalid"));
      return;
    }
    const changed = changedFields(fieldsOf(current.record), parsed.value);
    if (Object.keys(changed).length === 0) {
      stop();
      return;
    }
    change(({ record, typed, rejections }) => ({
      ...draftOf(record, typed),
      rejections,
    }));
    startSaving(async () => {
      const result = await update(current.record, changed);
      if (!result.ok) {
        const { kind } = result.error;
        change((latest) => failed(latest, kind, refusedField?.(kind)));
        return;
      }
      await reads.replace(result.value);
      stop();
    });
  };

  return {
    draft,
    change,
    isChanged,
    isSaving,
    /** True once the member left an edit. */
    edited,
    start: (record: Kept) =>
      setDraft(draftOf(record, typedOf(fieldsOf(record)))),
    /** Leaves the edit and reads the record and the lists again. */
    reload: () => {
      stop();
      if (draft !== null) reads.refresh(draft.record);
    },
    bar:
      draft === null
        ? undefined
        : {
            ...bar,
            onDone: () => save(draft),
            isDoneDisabled: draft.failure === "conflict",
            onDiscard: stop,
          },
  };
};
