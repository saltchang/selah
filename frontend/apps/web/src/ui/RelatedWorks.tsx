import { useLingui } from "@lingui/react";
import { cleaned } from "@selah/core/domain/fields";
import { searchFor } from "@selah/core/domain/search";
import type { RelatedWork } from "@selah/core/domain/link";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { StateView } from "@selah/ui/StateView";
import { LibraryPicker } from "@selah/ui-domain/LibraryPicker";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { reasonOf } from "./errors";
import { LinkSection, RemoveButton, type LinkEdit } from "./LinkSection";
import { linkLabels } from "./linkLabels";
import {
  loaded,
  searchKey,
  workLinksKey,
  type LinksOfWork,
  type SearchLibrary,
  type WorkLinkActions,
} from "./queries";
import { useRecordLink } from "./recordLink";

const messages = {
  choose: /*i18n*/ {
    id: "library.related.choose",
    message: "Choose from the library",
  },
  title: /*i18n*/ {
    id: "library.related.title",
    message: "Choose related works",
  },
  hint: /*i18n*/ {
    id: "library.related.hint",
    message: "Search for the work to add.",
  },
  search: /*i18n*/ { id: "search.label", message: "Search the library" },
  searching: /*i18n*/ { id: "search.loading", message: "Searching…" },
  nothing: /*i18n*/ {
    id: "search.empty",
    message: "Nothing found for “{text}”",
  },
  done: /*i18n*/ { id: "library.links.done", message: "Done" },
};

const pauseBeforeSearch = 300;

/** The value once it stays the same for a moment, so a search does not run for each letter. */
const useSettled = (value: string): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), pauseBeforeSearch);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
};

/** Why the picker lists no work. */
function NoWorks({
  text,
  error,
  isLoading,
}: Readonly<{
  text: string;
  error: Readonly<Error> | null;
  isLoading: boolean;
}>) {
  const { _ } = useLingui();
  if (text === "") return <StateView state="empty" title={_(messages.hint)} />;
  if (isLoading)
    return <StateView state="loading" title={_(messages.searching)} />;
  return error === null ? (
    <StateView
      state="empty"
      title={_({ ...messages.nothing, values: { text } })}
    />
  ) : (
    <StateView state="error" title={_(reasonOf(error))} />
  );
}

function WorkPicker({
  workId,
  links,
  search,
  related,
  edit,
}: Readonly<{
  workId: string;
  links: WorkLinkActions;
  search: SearchLibrary;
  related: readonly RelatedWork[];
  edit: LinkEdit;
}>) {
  const { _ } = useLingui();
  const [isOpen, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const text = cleaned(useSettled(typed));
  // shortcut: lists only the first page of the results, load more pages when a member cannot narrow the search enough.
  const { data, error, isLoading } = useQuery({
    queryKey: [...searchKey, "picker", text],
    queryFn: () => loaded(search(searchFor(text), null)),
    enabled: isOpen && text !== "",
  });
  const works = (data?.items ?? [])
    .map(({ work }) => work)
    .filter(({ id }) => id !== workId);
  const relatedIds = related.map(({ id }) => id);
  const relate = async ({ id, title }: RelatedWork) => {
    // The section shows why the server refused the work, which the picker would cover.
    if (!(await edit.add(title, () => links.relate(workId, id))))
      setOpen(false);
  };
  return (
    <>
      <Button variant="dashed-row" onPress={() => setOpen(true)}>
        {_(messages.choose)}
      </Button>
      <LibraryPicker
        title={_(messages.title)}
        isOpen={isOpen}
        onOpenChange={setOpen}
        search={{
          label: _(messages.search),
          value: typed,
          onChange: setTyped,
        }}
        works={works.map(({ id, title, subtitle }) => ({
          id,
          title,
          ...(subtitle === null ? {} : { subtitle }),
          versions: [],
        }))}
        pick="work"
        selectedKeys={relatedIds}
        disabledKeys={relatedIds}
        onSelectionChange={(keys) => {
          for (const work of works)
            if (keys.includes(work.id) && !relatedIds.includes(work.id))
              void relate(work);
        }}
        empty={<NoWorks text={text} error={error} isLoading={isLoading} />}
        doneLabel={_(messages.done)}
      />
    </>
  );
}

/** The works that are related to a work. */
export function RelatedWorks({
  workId,
  links,
  search,
  canChange,
}: LinksOfWork & Readonly<{ search: SearchLibrary }>) {
  const link = useRecordLink();
  return (
    <LinkSection
      title={linkLabels.related}
      queryKey={[...workLinksKey, "related", workId]}
      load={() => links.relatedTo(workId)}
      canChange={canChange}
      list={(works, edit) => (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {works.map(({ id, title, subtitle }) => (
            <li
              key={id}
              className="flex items-center justify-between gap-3 py-3"
            >
              <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
                <Link href={`/works/${id}`} routerOptions={link}>
                  {title}
                </Link>
                {subtitle === null ? null : (
                  <span className="text-fs-xs text-ink-mute">{subtitle}</span>
                )}
              </div>
              {edit && (
                <RemoveButton
                  name={title}
                  onPress={() =>
                    void edit.remove(title, () => links.unrelate(workId, id))
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
      form={(works, edit) => (
        <WorkPicker
          workId={workId}
          links={links}
          search={search}
          related={works}
          edit={edit}
        />
      )}
    />
  );
}
