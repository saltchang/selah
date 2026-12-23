import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { errors, isKind, reasonOf, type Message } from "./errors";
import { loaded, searchKey, themeWorksKey, workLinksKey } from "./queries";
import { noText } from "./RecordParts";

const messages = {
  loading: /*i18n*/ {
    id: "library.links.loading",
    message: "Loading {section}…",
  },
  edit: /*i18n*/ { id: "library.links.edit", message: "Edit {section}" },
  done: /*i18n*/ { id: "library.links.done", message: "Done" },
  remove: /*i18n*/ { id: "library.links.remove", message: "Remove" },
  removeNamed: /*i18n*/ {
    id: "library.links.removeNamed",
    message: "Remove “{name}”",
  },
  added: /*i18n*/ { id: "library.links.added", message: "Added “{name}”." },
  removed: /*i18n*/ {
    id: "library.links.removed",
    message: "Removed “{name}”.",
  },
  saving: /*i18n*/ {
    id: "library.updateMusicWork.saving",
    message: "Saving…",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

type Save = () => Promise<Result<unknown>>;

/** The changes of a section. Each one resolves to whether the server saved it. */
export interface LinkEdit {
  readonly add: (name: string, save: Save) => Promise<boolean>;
  readonly remove: (name: string, save: Save) => Promise<boolean>;
}

export function RemoveButton({
  name,
  onPress,
}: Readonly<{ name: string; onPress: () => void }>) {
  const { _ } = useLingui();
  return (
    <Button
      variant="chip"
      aria-label={_({ ...messages.removeNamed, values: { name } })}
      onPress={onPress}
    >
      {_(messages.remove)}
    </Button>
  );
}

/** Moves the focus to the refused field in the element with the ref, once for each refusal. */
export const useFocusOnRefusal = (refusals: number) => {
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refusals === 0) return;
    form.current
      ?.querySelector<HTMLElement>('input[aria-invalid="true"]')
      ?.focus();
  }, [refusals]);
  return form;
};

type Progress =
  Readonly<{ status: string }> | Readonly<{ failure: AppErrorKind }>;

const useLinkEdit = (onRemoved: () => void) => {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<Progress>({ status: "" });
  const change = async (save: Save, done: string): Promise<boolean> => {
    setProgress({ status: _(messages.saving) });
    const result = await save();
    if (!result.ok) {
      setProgress({ failure: result.error.kind });
      return false;
    }
    void queryClient.invalidateQueries({ queryKey: searchKey });
    void queryClient.invalidateQueries({ queryKey: themeWorksKey });
    await queryClient.invalidateQueries({ queryKey: workLinksKey });
    setProgress({ status: done });
    return true;
  };
  const edit: LinkEdit = {
    add: (name, save) =>
      change(save, _({ ...messages.added, values: { name } })),
    remove: async (name, save) => {
      const saved = await change(
        save,
        _({ ...messages.removed, values: { name } }),
      );
      // The button that had the focus is gone.
      if (saved) onRemoved();
      return saved;
    },
  };
  return { edit, progress, clear: () => setProgress({ status: "" }) };
};

function ChangeProgress({ progress }: Readonly<{ progress: Progress }>) {
  const { _ } = useLingui();
  return (
    <>
      <output className="text-fs-xs text-ink-mute">
        {"status" in progress ? progress.status : ""}
      </output>
      {"failure" in progress ? (
        <Banner tone="danger">{_(errors[progress.failure])}</Banner>
      ) : null}
    </>
  );
}

export function LoadingRow({ section }: Readonly<{ section: string }>) {
  const { _ } = useLingui();
  return (
    <StateView
      state="loading"
      variant="row"
      title={_({ ...messages.loading, values: { section } })}
    />
  );
}

/** What a section shows in place of its items: it loads, it failed, or it is empty. */
function NoItems({
  section,
  error,
  isEmpty,
  onRetry,
}: Readonly<{
  section: string;
  error: Readonly<Error> | null;
  isEmpty: boolean;
  onRetry: () => void;
}>) {
  const { _ } = useLingui();
  if (isEmpty)
    return (
      <StateView
        state="empty"
        variant="row"
        title={_({ ...noText.missing, values: { field: section } })}
      />
    );
  if (error === null) return <LoadingRow section={section} />;
  return (
    <StateView
      state="error"
      variant="row"
      title={_(reasonOf(error))}
      action={
        <Button variant="secondary" onPress={onRetry}>
          {_(messages.retry)}
        </Button>
      }
    />
  );
}

function EditButton({
  section,
  isEditing,
  onPress,
}: Readonly<{ section: string; isEditing: boolean; onPress: () => void }>) {
  const { _ } = useLingui();
  return (
    <Button variant="chip" onPress={onPress}>
      {isEditing
        ? _(messages.done)
        : _({ ...messages.edit, values: { section } })}
    </Button>
  );
}

export type LinkSectionProps<Item> = Readonly<{
  title: Message;
  queryKey: readonly string[];
  load: () => Promise<Result<readonly Item[]>>;
  canChange: boolean;
  /** The items, with buttons that remove them when `edit` is given. It is not called without items. */
  list: (items: readonly Item[], edit: LinkEdit | null) => ReactElement;
  /** What adds an item. */
  form: (items: readonly Item[], edit: LinkEdit) => ReactElement;
}>;

/** A section of a work that an editor changes one item at a time, such as its themes. */
export function LinkSection<Item>({
  title,
  queryKey,
  load,
  canChange,
  list,
  form,
}: LinkSectionProps<Item>) {
  const { _ } = useLingui();
  const region = useRef<HTMLElement>(null);
  const [isEditing, setEditing] = useState(false);
  const { edit, progress, clear } = useLinkEdit(() => region.current?.focus());
  const {
    data: items,
    error,
    refetch,
  } = useQuery({ queryKey, queryFn: () => loaded(load()) });
  const section = _(title);
  const isEdited = isEditing && canChange;
  // A server that is older than the App has no links.
  if (isKind(error, "notFound")) return null;

  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label={section}
      className="flex flex-col gap-3 outline-offset-2 outline-focus focus-visible:outline-2"
    >
      <div className="flex items-center justify-between gap-3">
        <SectionHeading title={section} size="label" />
        {canChange && items ? (
          <EditButton
            section={section}
            isEditing={isEditing}
            onPress={() => {
              clear();
              setEditing(!isEditing);
            }}
          />
        ) : null}
      </div>
      {items === undefined || items.length === 0 ? (
        <NoItems
          section={section}
          error={error}
          isEmpty={items !== undefined}
          onRetry={() => void refetch()}
        />
      ) : (
        list(items, isEdited ? edit : null)
      )}
      {items && isEdited ? (
        <>
          {form(items, edit)}
          <ChangeProgress progress={progress} />
        </>
      ) : null}
    </section>
  );
}
