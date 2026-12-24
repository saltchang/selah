import { useLingui } from "@lingui/react";
import {
  bpmScale,
  countFilters,
  listFilters,
  noFilters,
  resultTypes,
  type BpmRange,
  type FilterOptions,
  type ListFilter,
  type ResultType,
  type SearchFilters as Filters,
} from "@selah/core/domain/search";
import { isLanguageTag } from "@selah/core/domain/version";
import { scoreTypes } from "@selah/core/domain/scoreFile";
import { Badge } from "@selah/ui/Badge";
import { Button } from "@selah/ui/Button";
import { Checkbox, CheckboxGroup } from "@selah/ui/CheckboxGroup";
import { Chip, ChipGroup } from "@selah/ui/ChipGroup";
import type { Content } from "@selah/ui/content";
import { Dialog, DialogTrigger } from "@selah/ui/Dialog";
import { Icon } from "@selah/ui/Icon";
import { ChevronDown } from "@selah/ui/icons";
import { Popover } from "@selah/ui/Popover";
import { Sheet, SheetTrigger } from "@selah/ui/Sheet";
import { Slider } from "@selah/ui/Slider";
import { StateView } from "@selah/ui/StateView";
import { useMediaQuery } from "@selah/ui/useMediaQuery";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { isKind, reasonOf, type Message } from "./errors";
import { focusHeading } from "./focusHeading";
import { linkLabels } from "./linkLabels";
import { searchFiltersQuery, type LoadSearchFilters } from "./queries";
import { scoreTypeNames } from "./ScoreFiles";
import { keyName, languageName, versionLabels } from "./versionLabels";

const messages = {
  types: /*i18n*/ { id: "search.types", message: "Result type" },
  all: /*i18n*/ { id: "search.type.all", message: "All" },
  filters: /*i18n*/ { id: "search.filters", message: "Filters" },
  scoreType: /*i18n*/ {
    id: "library.scoreFiles.scoreType",
    message: "Score type",
  },
  slowest: /*i18n*/ { id: "search.filters.slowest", message: "Slowest" },
  fastest: /*i18n*/ { id: "search.filters.fastest", message: "Fastest" },
  clear: /*i18n*/ { id: "search.filters.clear", message: "Clear" },
  clearAll: /*i18n*/ { id: "search.filters.clearAll", message: "Clear all" },
  done: /*i18n*/ { id: "search.filters.done", message: "Done" },
  loading: /*i18n*/ {
    id: "search.filters.loading",
    message: "Loading the filters…",
  },
  empty: /*i18n*/ {
    id: "search.filters.empty",
    message: "The library has nothing to filter by yet.",
  },
  applied: /*i18n*/ {
    id: "search.filters.applied",
    message:
      "{count, plural, one {# filter} other {# filters}} applied: {filters}",
  },
  separator: /*i18n*/ { id: "search.filters.separator", message: ", " },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

const typeNames: Record<ResultType, Message> = {
  work: /*i18n*/ { id: "search.type.work", message: "Works" },
  person: /*i18n*/ { id: "search.people", message: "People" },
  theme: /*i18n*/ { id: "library.links.themes", message: "Themes" },
  lyrics: /*i18n*/ { id: "library.version.lyrics", message: "Lyrics" },
};

const listLabels: Record<ListFilter, Message> = {
  keys: versionLabels.key,
  timeSignatures: versionLabels.timeSignature,
  languages: versionLabels.language,
  themes: linkLabels.themes,
  scoreTypes: messages.scoreType,
};

/** The name of a value for the member. A value that only a URL has, and the library cannot, shows as it is. */
const useValueName = () => {
  const { _, i18n } = useLingui();
  return (filter: ListFilter, value: string): string => {
    if (filter === "keys") return keyName(value);
    if (filter === "languages" && isLanguageTag(value))
      return languageName(value, i18n);
    const scoreType = scoreTypes.find((type) => type === value);
    return filter === "scoreTypes" && scoreType !== undefined
      ? _(scoreTypeNames[scoreType])
      : value;
  };
};

const rangeName = ({ min, max }: BpmRange): string =>
  `${min ?? ""}–${max ?? ""}`;

type FacetProps = Readonly<{
  label: string;
  /** What the member picked. Undefined without a value. */
  badge: string | undefined;
  onClear: () => void;
  children: Content;
}>;

/** A chip that opens a filter: in a popover from 1,200 px, in a dialog from 768 px, and in a sheet below it. */
function Facet({ label, badge, onClear, children }: FacetProps) {
  const { _ } = useLingui();
  const isDesktop = useMediaQuery("(width >= 1200px)");
  const isTablet = useMediaQuery("(width >= 768px)");
  const chip = (
    <Button variant="chip">
      <>
        {label}
        {badge === undefined ? null : <Badge tone="gold-soft">{badge}</Badge>}
        <Icon icon={ChevronDown} size="small" />
      </>
    </Button>
  );
  const content = (
    <>
      <div className="max-h-72 overflow-y-auto p-1">{children}</div>
      <div className="flex justify-end gap-3">
        <Button
          variant="ghost"
          isDisabled={badge === undefined}
          onPress={onClear}
        >
          {_(messages.clear)}
        </Button>
        <Button slot="close">{_(messages.done)}</Button>
      </div>
    </>
  );
  if (isDesktop)
    return (
      <DialogTrigger>
        {chip}
        <Popover aria-label={label} placement="bottom start">
          {content}
        </Popover>
      </DialogTrigger>
    );
  return isTablet ? (
    <DialogTrigger>
      {chip}
      <Dialog title={label}>{content}</Dialog>
    </DialogTrigger>
  ) : (
    <SheetTrigger>
      {chip}
      <Sheet title={label}>{content}</Sheet>
    </SheetTrigger>
  );
}

type FilterProps = Readonly<{
  filters: Filters;
  options: FilterOptions;
  onChange: (filters: Filters) => void;
}>;

function ListFacet({
  name,
  filters,
  options,
  onChange,
}: FilterProps & Readonly<{ name: ListFilter }>) {
  const { _ } = useLingui();
  const nameOf = useValueName();
  const picked = filters[name];
  // A URL may have a value that the library no longer has, which the member can still clear.
  const offered = [...new Set([...options[name], ...picked])];
  if (offered.length === 0) return null;
  const [first, ...rest] = picked;
  const more = rest.length === 0 ? "" : ` +${rest.length}`;
  const change = (values: readonly string[]) =>
    onChange({ ...filters, [name]: values });
  return (
    <Facet
      label={_(listLabels[name])}
      badge={first === undefined ? undefined : `${nameOf(name, first)}${more}`}
      onClear={() => change([])}
    >
      <CheckboxGroup
        label={_(listLabels[name])}
        isLabelHidden
        orientation="horizontal"
        value={picked}
        onChange={change}
      >
        {offered.map((value) => (
          <Checkbox key={value} value={value}>
            {nameOf(name, value)}
          </Checkbox>
        ))}
      </CheckboxGroup>
    </Facet>
  );
}

type Scale = Readonly<{ min: number; max: number }>;

const endsOf = (bpm: BpmRange | null, { min, max }: Scale): number[] => [
  bpm?.min ?? min,
  bpm?.max ?? max,
];

/** The range between the thumbs, or `null` when they are at both ends of the scale. */
const rangeOf = (
  [from, to]: readonly number[],
  { min, max }: Scale,
): BpmRange | null =>
  from === undefined || to === undefined || (from === min && to === max)
    ? null
    : { min: from, max: to };

const nameOfRange = (bpm: BpmRange | null): string | undefined =>
  bpm === null ? undefined : rangeName(bpm);

function BpmFacet({
  filters,
  onChange,
  scale,
}: Omit<FilterProps, "options"> & Readonly<{ scale: Scale }>) {
  const { _ } = useLingui();
  const applied = nameOfRange(filters.bpm);
  // Where the member moves a thumb to, until the URL has another range.
  const [pending, setPending] = useState<number[] | undefined>();
  const [over, setOver] = useState(applied);
  if (over !== applied) {
    setOver(applied);
    setPending(undefined);
  }

  // The slider reports the end of a move only for a pointer and the keyboard, not for assistive technology, so a move
  // ends when the thumbs rest.
  useEffect(() => {
    if (pending === undefined) return undefined;
    const bpm = rangeOf(pending, scale);
    if (nameOfRange(bpm) === applied) return undefined;
    const timer = setTimeout(() => onChange({ ...filters, bpm }), 300);
    return () => clearTimeout(timer);
  });

  return (
    <Facet
      label={_(versionLabels.bpm)}
      badge={applied}
      onClear={() => onChange({ ...filters, bpm: null })}
    >
      <Slider<number[]>
        label={_(versionLabels.bpm)}
        minValue={scale.min}
        maxValue={scale.max}
        value={pending ?? endsOf(filters.bpm, scale)}
        onChange={(values: Readonly<number[]>) => setPending([...values])}
        thumbLabels={[_(messages.slowest), _(messages.fastest)]}
      />
    </Facet>
  );
}

const hasOptions = (options: FilterOptions): boolean =>
  options.bpm !== null || listFilters.some((name) => options[name].length > 0);

function Facets({
  load,
  filters,
  onChange,
}: Readonly<{ load: LoadSearchFilters }> & Omit<FilterProps, "options">) {
  const { _ } = useLingui();
  const { data, error, isFetching, refetch } = useQuery(
    searchFiltersQuery(load),
  );
  if (data !== undefined) {
    if (!hasOptions(data) && countFilters(filters) === 0)
      return (
        <StateView state="empty" variant="row" title={_(messages.empty)} />
      );
    const facet = { filters, options: data, onChange };
    const scale = bpmScale(data.bpm, filters.bpm);
    return (
      <div className="flex flex-wrap items-center gap-2">
        <ListFacet name="keys" {...facet} />
        {scale === null ? null : (
          <BpmFacet filters={filters} onChange={onChange} scale={scale} />
        )}
        <ListFacet name="timeSignatures" {...facet} />
        <ListFacet name="languages" {...facet} />
        <ListFacet name="themes" {...facet} />
        <ListFacet name="scoreTypes" {...facet} />
      </div>
    );
  }
  if (error === null)
    return (
      // As high as a row of chips, so the browser returns to the scroll position of the list below.
      <output className="flex h-9 items-center text-fs-sm text-ink-soft">
        {_(messages.loading)}
      </output>
    );
  // A server that is older than the App has no filters.
  if (isKind(error, "notFound")) return null;
  return (
    <StateView
      state="error"
      variant="row"
      title={_(reasonOf(error))}
      action={
        <Button
          variant="secondary"
          isDisabled={isFetching}
          onPress={() => void refetch()}
        >
          {_(messages.retry)}
        </Button>
      }
    />
  );
}

function Applied({
  filters,
  onChange,
}: Readonly<Omit<FilterProps, "options">>) {
  const { _ } = useLingui();
  const nameOf = useValueName();
  const listed = (name: ListFilter) =>
    filters[name]
      .map((value) => nameOf(name, value))
      .join(_(messages.separator));
  const names = [
    listed("keys"),
    filters.bpm === null
      ? ""
      : `${rangeName(filters.bpm)} ${_(versionLabels.bpm)}`,
    listed("timeSignatures"),
    listed("languages"),
    listed("themes"),
    listed("scoreTypes"),
  ];
  const count = countFilters(filters);
  if (count === 0) return null;
  const values = {
    count,
    filters: names.filter((name) => name !== "").join(" · "),
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-fs-sm text-ink-soft">
      <p className="wrap-anywhere">{_({ ...messages.applied, values })}</p>
      <Button
        variant="ghost"
        onPress={() => {
          // The button goes away with the filters.
          focusHeading();
          onChange(noFilters);
        }}
      >
        {_(messages.clearAll)}
      </Button>
    </div>
  );
}

/** The filters of a search. Each change applies at once. */
export function SearchFilters({
  load,
  filters,
  onChange,
}: Readonly<{ load: LoadSearchFilters }> & Omit<FilterProps, "options">) {
  const { _ } = useLingui();
  return (
    <section aria-label={_(messages.filters)} className="flex flex-col gap-3">
      <Facets load={load} filters={filters} onChange={onChange} />
      <Applied filters={filters} onChange={onChange} />
    </section>
  );
}

/** Picks the only type of result to show. */
export function ResultTypes({
  type,
  onChange,
}: Readonly<{
  type: ResultType | null;
  onChange: (type: ResultType | null) => void;
}>) {
  const { _ } = useLingui();
  return (
    <ChipGroup
      aria-label={_(messages.types)}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[type ?? "all"]}
      onSelectionChange={(
        keys: "all" | Readonly<ReadonlySet<string | number>>,
      ) => {
        const [picked] = keys;
        onChange(resultTypes.find((known) => known === picked) ?? null);
      }}
    >
      {[
        <Chip key="all" id="all">
          {_(messages.all)}
        </Chip>,
        ...resultTypes.map((known) => (
          <Chip key={known} id={known}>
            {_(typeNames[known])}
          </Chip>
        )),
      ]}
    </ChipGroup>
  );
}
