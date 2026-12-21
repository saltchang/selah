import { Button } from "@selah/ui/Button";
import type { Content } from "@selah/ui/content";
import { Dialog } from "@selah/ui/Dialog";
import {
  Disclosure,
  DisclosureGroup,
  DisclosureHeader,
  DisclosurePanel,
} from "@selah/ui/Disclosure";
import { GridList, GridListItem } from "@selah/ui/GridList";
import { SearchField } from "@selah/ui/SearchField";
import { Sheet } from "@selah/ui/Sheet";
import { useSyncExternalStore } from "react";
import type { Key } from "react-aria-components";

export type PickerVersion = Readonly<{
  id: string;
  label: string;
  /** A line under the label, such as the key and the score's format. */
  meta?: string;
}>;

export type PickerWork = Readonly<{
  id: string;
  title: string;
  subtitle?: string;
  versions: readonly PickerVersion[];
}>;

export type LibraryPickerProps = Readonly<{
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The search field. The screen searches the library and passes the results as `works`. */
  search: Readonly<{
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
  }>;
  works: readonly PickerWork[];
  /**
   * - `work`: picks works, such as the works of an album.
   * - `version`: a work expands to its versions, and picks versions, such as the versions of a playlist.
   */
  pick: "work" | "version";
  /** The `id` of each picked work or version. */
  selectedKeys: readonly Key[];
  onSelectionChange: (keys: readonly Key[]) => void;
  /** The `id` of each item of `pick` that cannot be picked, such as a version already in the playlist. */
  disabledKeys?: readonly Key[];
  /** What shows when `works` is empty, such as a StateView. */
  empty: Content;
  /** The text of the button that closes the picker. */
  doneLabel: string;
}>;

// The md breakpoint of the design tokens: the picker is a Dialog at this width and wider, and a Sheet below it.
const WIDE = "(width >= 768px)";

const subscribe = (onChange: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const isWide = (): boolean => matchMedia(WIDE).matches;

// GridList gives a Set of keys, or "all" only for select all, which no list here offers. The parameter is unknown
// because a Set is not a read-only type.
const keysOf =
  (all: readonly Key[]) =>
  (selection: unknown): readonly Key[] =>
    selection instanceof Set ? all.filter((key) => selection.has(key)) : all;

type ListProps = Pick<
  LibraryPickerProps,
  "works" | "selectedKeys" | "onSelectionChange" | "disabledKeys"
>;

function WorkList({
  works,
  selectedKeys,
  onSelectionChange,
  disabledKeys,
  title,
}: ListProps & Pick<LibraryPickerProps, "title">) {
  return (
    <div className="selah-library-picker-works">
      <GridList
        aria-label={title}
        selectionMode="multiple"
        selectedKeys={selectedKeys}
        disabledKeys={disabledKeys}
        onSelectionChange={(selection: unknown) =>
          onSelectionChange(keysOf(works.map(({ id }) => id))(selection))
        }
      >
        {works.map(({ id, title: workTitle, subtitle }) => (
          <GridListItem key={id} id={id} textValue={workTitle}>
            <span className="selah-library-picker-item">
              <span className="selah-library-picker-title">{workTitle}</span>
              {subtitle === undefined ? null : (
                <span className="selah-library-picker-subtitle">
                  {subtitle}
                </span>
              )}
            </span>
          </GridListItem>
        ))}
      </GridList>
    </div>
  );
}

function VersionList({
  works,
  selectedKeys,
  onSelectionChange,
  disabledKeys,
}: ListProps) {
  return (
    <div className="selah-library-picker-versions">
      <DisclosureGroup allowsMultipleExpanded>
        {works.map(({ id, title, subtitle, versions }) => {
          const versionIds: readonly Key[] = versions.map(
            (version) => version.id,
          );
          const others = selectedKeys.filter(
            (key) => !versionIds.includes(key),
          );
          return (
            <Disclosure key={id} id={id}>
              <DisclosureHeader>
                <span className="selah-library-picker-item">
                  <span className="selah-library-picker-title">{title}</span>
                  {subtitle === undefined ? null : (
                    <span className="selah-library-picker-subtitle">
                      {subtitle}
                    </span>
                  )}
                </span>
              </DisclosureHeader>
              <DisclosurePanel>
                <GridList
                  aria-label={title}
                  selectionMode="multiple"
                  disabledKeys={disabledKeys}
                  selectedKeys={selectedKeys.filter((key) =>
                    versionIds.includes(key),
                  )}
                  onSelectionChange={(selection: unknown) =>
                    onSelectionChange([
                      ...others,
                      ...keysOf(versionIds)(selection),
                    ])
                  }
                >
                  {versions.map(({ id: versionId, label, meta }) => (
                    <GridListItem
                      key={versionId}
                      id={versionId}
                      textValue={label}
                    >
                      <span className="selah-library-picker-item">
                        <span className="selah-library-picker-title">
                          {label}
                        </span>
                        {meta === undefined ? null : (
                          <span className="selah-library-picker-meta">
                            {meta}
                          </span>
                        )}
                      </span>
                    </GridListItem>
                  ))}
                </GridList>
              </DisclosurePanel>
            </Disclosure>
          );
        })}
      </DisclosureGroup>
    </div>
  );
}

/**
 * Searches the library and picks works or versions. At the md breakpoint and wider it is a Dialog; below it, a Sheet
 * from the bottom edge.
 */
export function LibraryPicker({
  title,
  isOpen,
  onOpenChange,
  search,
  works,
  pick,
  selectedKeys,
  onSelectionChange,
  disabledKeys,
  empty,
  doneLabel,
}: LibraryPickerProps) {
  const wide = useSyncExternalStore(subscribe, isWide);
  const list = { works, selectedKeys, onSelectionChange, disabledKeys };
  const content = (
    <>
      <SearchField {...search} />
      {works.length === 0 ? (
        <div>{empty}</div>
      ) : pick === "work" ? (
        <WorkList {...list} title={title} />
      ) : (
        <VersionList {...list} />
      )}
      <div className="selah-library-picker-actions">
        <Button slot="close">{doneLabel}</Button>
      </div>
    </>
  );
  const overlay = { title, isOpen, onOpenChange };
  return wide ? (
    <Dialog {...overlay}>{content}</Dialog>
  ) : (
    <Sheet {...overlay} position="bottom">
      {content}
    </Sheet>
  );
}
