import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import { changedFields, isSame } from "@selah/core/domain/fields";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, useTransition } from "react";
import type { Message } from "./errors";
import { searchKey } from "./queries";
import {
  draftOf,
  failed,
  rejected,
  type Draft,
  type FieldOf,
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
export interface EditableRecord<
  Kept,
  Fields extends object,
  Typed extends object,
> {
  readonly fieldsOf: (record: Kept) => Fields;
  readonly typedOf: (fields: Fields) => Typed;
  readonly parse: (
    typed: Typed,
  ) =>
    | { readonly ok: true; readonly value: Fields }
    | { readonly ok: false; readonly invalid: readonly FieldOf<Typed>[] };
  /** The field that is the reason of a failed save, which the form then shows beside the field. */
  readonly refusedField?: (kind: AppErrorKind) => FieldOf<Typed> | undefined;
  /** The query of the record, and the lists that show a part of it. */
  readonly queryKey: (record: Kept) => readonly string[];
  readonly listsKey: readonly string[];
}

/** Puts what an edit saved in place of what the client read before. */
const useSavedReads = <Kept>({
  queryKey,
  listsKey,
}: Pick<EditableRecord<Kept, object, object>, "queryKey" | "listsKey">) => {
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

interface BarLabels {
  readonly unchanged: Message;
  readonly unsaved: Message;
  readonly done: Message;
}

const editLabels: BarLabels = {
  unchanged: messages.unchanged,
  unsaved: messages.unsaved,
  done: messages.save,
};

/** The parts of the edit bar that are the same for each draft. */
const useEditBar = (
  isChanged: boolean,
  isSaving: boolean,
  labels: BarLabels,
) => {
  const { _ } = useLingui();
  const unsaved = isChanged ? labels.unsaved : labels.unchanged;
  return {
    ...useDiscardLabels(),
    status: _(isSaving ? messages.saving : unsaved),
    cancelLabel: _(messages.cancel),
    doneLabel: _(labels.done),
    isSaving,
    hasChanges: isChanged,
  };
};

/** The edit of one record: the draft, its save, and the edit bar of DetailLayout. */
export const useRecordEdit = <
  Kept,
  Fields extends object,
  Typed extends object,
>(
  record: EditableRecord<Kept, Fields, Typed>,
  update: (record: Kept, change: Partial<Fields>) => Promise<Result<Kept>>,
) => {
  type EditDraft = Draft<Kept, Typed>;
  const { fieldsOf, typedOf, parse, refusedField } = record;
  const reads = useSavedReads(record);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [edited, setEdited] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const isChanged =
    draft !== null && !isSame(draft.typed, typedOf(fieldsOf(draft.record)));
  const bar = useEditBar(isChanged, isSaving, editLabels);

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

/** What the form of a new record needs to know about a kind of record. */
export interface NewRecord<Fields, Typed extends object, Created> {
  readonly blank: Typed;
  readonly labels: BarLabels;
  readonly parse: (
    typed: Typed,
  ) =>
    | { readonly ok: true; readonly value: Fields }
    | { readonly ok: false; readonly invalid: readonly FieldOf<Typed>[] };
  readonly refusedField: (kind: AppErrorKind) => FieldOf<Typed> | undefined;
  readonly create: (
    fields: Fields,
    idempotencyKey: string,
  ) => Promise<Result<Created>>;
  /** Runs before the form closes. */
  readonly onCreated: (created: Created) => Promise<void>;
}

/** The form of a new record: the draft, its creation, and the edit bar. `isOpen` says whether the form starts open. */
export const useNewRecord = <Fields, Typed extends object, Created>(
  {
    blank,
    labels,
    parse,
    refusedField,
    create,
    onCreated,
  }: NewRecord<Fields, Typed, Created>,
  isOpen: boolean,
) => {
  type NewDraft = Draft<null, Typed>;
  const [draft, setDraft] = useState<NewDraft | null>(
    isOpen ? () => draftOf(null, blank) : null,
  );
  const [edited, setEdited] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const isChanged = draft !== null && !isSame(draft.typed, blank);
  const bar = useEditBar(isChanged, isSaving, labels);
  // The same fields keep their key, so a retry after a lost response creates no second record.
  const request = useRef<Readonly<{ fields: Fields; key: string }>>(null);
  const keyFor = (fields: Fields): string => {
    if (request.current === null || !isSame(request.current.fields, fields))
      request.current = { fields, key: crypto.randomUUID() };
    return request.current.key;
  };

  const change = (next: (draft: NewDraft) => NewDraft) =>
    setDraft((latest) => latest && next(latest));
  const stop = () => {
    request.current = null;
    setDraft(null);
    setEdited(true);
  };
  const save = (current: NewDraft) => {
    const parsed = parse(current.typed);
    if (!parsed.ok) {
      setDraft(rejected(current, parsed.invalid, "invalid"));
      return;
    }
    change(({ typed, rejections }) => ({
      ...draftOf(null, typed),
      rejections,
    }));
    startSaving(async () => {
      const result = await create(parsed.value, keyFor(parsed.value));
      if (!result.ok) {
        const { kind } = result.error;
        change((latest) => failed(latest, kind, refusedField(kind)));
        return;
      }
      await onCreated(result.value);
      stop();
    });
  };

  return {
    draft,
    change,
    isChanged,
    isSaving,
    /** True once the member left the form. */
    edited,
    start: () => setDraft(draftOf(null, blank)),
    bar:
      draft === null
        ? undefined
        : { ...bar, onDone: () => save(draft), onDiscard: stop },
  };
};
