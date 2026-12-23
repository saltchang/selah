import { useLingui } from "@lingui/react";
import { cleaned } from "@selah/core/domain/fields";
import { worksTitled } from "@selah/core/domain/library";
import { isSearchable } from "@selah/core/domain/search";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery } from "@tanstack/react-query";
import { loaded, searchKey, type SearchLibrary } from "./queries";
import { useSettled } from "./useSettled";

const messages = {
  title: /*i18n*/ {
    id: "library.sameTitle.title",
    message: "Works with the same title",
  },
  searching: /*i18n*/ {
    id: "library.sameTitle.searching",
    message: "Looking for works with the same title…",
  },
  failed: /*i18n*/ {
    id: "library.sameTitle.failed",
    message: "selah cannot check for works with the same title.",
  },
  none: /*i18n*/ {
    id: "library.sameTitle.none",
    message: "No work has the same title.",
  },
};

/** The works that already have the title that the editor types, so nobody adds a work twice. */
export function SameTitles({
  typed,
  search,
}: Readonly<{ typed: string; search: SearchLibrary }>) {
  const { _ } = useLingui();
  const title = cleaned(useSettled(typed));
  const isSought = title !== "" && isSearchable(title);
  // shortcut: checks only the first page of the results, add a search by the exact title when a common title fills it.
  const { data, error } = useQuery({
    queryKey: [...searchKey, "title", title],
    queryFn: () => loaded(search(title, null)),
    enabled: isSought,
  });
  if (!isSought) return null;
  if (error !== null)
    return <StateView state="error" variant="row" title={_(messages.failed)} />;
  if (data === undefined)
    return (
      <StateView state="loading" variant="row" title={_(messages.searching)} />
    );
  const works = worksTitled(
    data.items.map(({ work }) => work),
    title,
  );
  if (works.length === 0)
    return <StateView state="empty" variant="row" title={_(messages.none)} />;
  return (
    <section
      aria-live="polite"
      aria-label={_(messages.title)}
      className="flex flex-col gap-2 border-y border-line py-3"
    >
      <SectionHeading title={_(messages.title)} size="label" level={3} />
      <ul className="flex flex-col gap-2">
        {works.map(({ id, title, subtitle }) => (
          <li key={id} className="flex flex-col gap-1 wrap-anywhere">
            <Link href={`/works/${id}`}>{title}</Link>
            {subtitle === null ? null : (
              <span className="text-fs-xs text-ink-mute">{subtitle}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
