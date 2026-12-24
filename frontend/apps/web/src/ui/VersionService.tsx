import { useLingui } from "@lingui/react";
import { isVersionSaved } from "@selah/core/application/offline";
import {
  isReadable,
  scoreTypesOf,
  scoreTypeToShow,
  type ScoreType,
} from "@selah/core/domain/scoreFile";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { Menu, MenuItem, MenuTrigger } from "@selah/ui/Menu";
import { StateView } from "@selah/ui/StateView";
import { ToggleButton } from "@selah/ui/ToggleButton";
import { ChevronDown, Moon, X } from "@selah/ui/icons";
import { ServiceChrome } from "@selah/ui-domain/ServiceChrome";
import {
  ServiceCounter,
  ServiceProgress,
} from "@selah/ui-domain/ServiceProgress";
import { useQuery } from "@tanstack/react-query";
import {
  type ReactElement,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useVersion, versionIn, versionStates } from "./FoundVersion";
import type { LibraryActions } from "./MusicWorkList";
import { notSavedMessage } from "./Offline";
import { savedMusicWorksQuery } from "./queries";
import { NoRecord } from "./RecordDetail";
import { scoreMessages, scoreTypeNames } from "./ScoreFiles";
import type { ScorePlace } from "./scorePlace";
import {
  NoScore,
  PageButtons,
  pageMessages,
  ScorePager,
  turned,
  useFits,
  useScore,
  type Score,
} from "./ScoreReader";
import { usePageKeys } from "./useScoreZoom";
import {
  useDarkTheme,
  useFullScreen,
  useSaveOnStart,
  useScreenOn,
  useTaps,
} from "./useServiceMode";

const messages = {
  eyebrow: /*i18n*/ {
    id: "library.service.eyebrow",
    message: "Service mode · {type}",
  },
  title: /*i18n*/ { id: "library.service.title", message: "Service mode" },
  leave: /*i18n*/ {
    id: "library.service.leave",
    message: "Leave service mode",
  },
  dark: /*i18n*/ { id: "library.service.dark", message: "Dark theme" },
};

/** The work of a version on the server or, while the server has not answered, on the device. */
const useServiceVersion = (library: LibraryActions, id: string) => {
  const { data: saved = [], isPending } = useQuery(
    savedMusicWorksQuery(library.offline.works),
  );
  const { found, known: read, title } = useVersion(library, id);
  const copy = found.isPending ? versionIn(saved, id) : undefined;
  const known = read ?? copy ?? null;
  const isSaved = known !== null && isVersionSaved(saved, known.version);
  return {
    found,
    known,
    title: known?.work.title ?? title,
    isRead: !isPending,
    isSaved,
  };
};

type ServiceVersion = ReturnType<typeof useServiceVersion>;
type Found = ServiceVersion["found"];
type Known = ServiceVersion["known"];

/** Saves the work that the device does not have, and tells whether that failed. */
const useNotSaved = (
  { offline }: LibraryActions,
  known: Known,
  isUnsaved: boolean,
): boolean => useSaveOnStart(offline, isUnsaved && known ? known.work : null);

function TypeMenu({
  types,
  type,
  onTypeChange,
}: Readonly<{
  types: readonly ScoreType[];
  type: ScoreType;
  onTypeChange: (type: ScoreType) => void;
}>) {
  const { _ } = useLingui();
  return (
    <MenuTrigger>
      <Button variant="secondary">
        <>
          {_(scoreTypeNames[type])}
          <Icon icon={ChevronDown} />
        </>
      </Button>
      <Menu
        aria-label={_(scoreMessages.scoreType)}
        selectionMode="single"
        defaultSelectedKeys={[type]}
        onAction={(key) => {
          const picked = types.find((known) => known === key);
          if (picked !== undefined && picked !== type) onTypeChange(picked);
        }}
      >
        {types.map((known) => (
          <MenuItem key={known} id={known}>
            {_(scoreTypeNames[known])}
          </MenuItem>
        ))}
      </Menu>
    </MenuTrigger>
  );
}

type PagesProps = Readonly<{
  score: Score;
  index: number;
  onIndexChange: (index: number) => void;
}>;

function Pages({ score, index, onIndexChange }: PagesProps) {
  const area = useRef<HTMLDivElement>(null);
  const getArea = useCallback(() => area.current, []);
  const { fits } = useFits(getArea, score);
  const turn = (step: 1 | -1) => onIndexChange(turned(score, index, step));
  usePageKeys(getArea, index, turn, { isWholeScreen: true });
  useTaps(getArea, turn);
  return (
    <div ref={area} className="size-full">
      <ScorePager
        score={score}
        index={index}
        onIndexChange={onIndexChange}
        widths={fits}
        isInstant
      />
    </div>
  );
}

function PageBar({ score, index, onIndexChange }: PagesProps) {
  const { _ } = useLingui();
  const count = score.pages.length;
  const position = index + 1;
  return (
    <div className="flex flex-col gap-2">
      <ServiceProgress
        aria-label={_(pageMessages.pages)}
        position={position}
        count={count}
        valueText={_({
          ...pageMessages.pageOf,
          values: { page: position, count },
        })}
      />
      <div className="flex justify-end">
        <PageButtons
          variant="icon-square"
          index={index}
          count={count}
          onTurn={(step) => onIndexChange(turned(score, index, step))}
        >
          <ServiceCounter position={position} count={count} />
        </PageButtons>
      </div>
    </div>
  );
}

/** Why no page is on view. */
function NoPages({
  found,
  known,
  type,
  children,
}: Readonly<{
  found: Found;
  known: Known;
  type: ScoreType | undefined;
  /** What a score that is not open yet shows. */
  children: Readonly<ReactElement>;
}>) {
  const { _ } = useLingui();
  if (known === null) return <NoRecord found={found} {...versionStates} />;
  if (type !== undefined) return children;
  const isEmpty = known.version.scoreFiles.length === 0;
  return (
    <StateView
      state="empty"
      variant="page"
      title={_(isEmpty ? scoreMessages.none : scoreMessages.notShown)}
    />
  );
}

function NotSaved({ title }: Readonly<{ title: string }>) {
  const { _ } = useLingui();
  return (
    <Banner tone="danger" variant="bar">
      {_({ ...notSavedMessage, values: { title } })}
    </Banner>
  );
}

function ThemeToggle() {
  const { _ } = useLingui();
  const { isDark, setDark } = useDarkTheme();
  return (
    <ToggleButton
      variant="square"
      aria-label={_(messages.dark)}
      isSelected={isDark}
      onChange={setDark}
    >
      <Icon icon={Moon} />
    </ToggleButton>
  );
}

type VersionServiceProps = Readonly<{
  id: string;
  library: LibraryActions;
  /** The place of the URL. */
  place: ScorePlace;
  /** Puts the place in the URL. */
  onMove: (place: ScorePlace) => void;
  onLeave: (place: ScorePlace) => void;
}>;

// The router renders the client again for a new URL, which takes half the time of a turn.
const URL_DELAY_MS = 300;

/** Puts the page on view in the URL once the member stops turning. */
const useLateMove = (
  { type, page }: ScorePlace & Readonly<{ page: number }>,
  { page: urlPage = 1 }: ScorePlace,
  onMove: (place: ScorePlace) => void,
) => {
  const move = useEffectEvent(onMove);
  useEffect(() => {
    if (page === urlPage) return undefined;
    const timer = setTimeout(() => move({ type, page }), URL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [type, page, urlPage]);
};

/** The score on view, and the page of it. */
const useServiceScore = ({
  id,
  library,
  place,
  onMove,
}: Omit<VersionServiceProps, "onLeave">) => {
  const version = useServiceVersion(library, id);
  const { isRead, isSaved } = version;
  const isNotSaved = useNotSaved(
    library,
    version.found.details,
    isRead && !isSaved,
  );
  const readable = (version.known?.version.scoreFiles ?? []).filter(isReadable);
  const type = scoreTypeToShow(readable, place.type);
  const { score, failure, retry } = useScore(
    (fileId) => library.scoreFiles.read(fileId, isSaved ? "device" : "server"),
    isRead ? readable.find(({ scoreType }) => scoreType === type) : undefined,
  );
  const [page, setPage] = useState(place.page ?? 1);
  const index = Math.min(page, score?.pages.length ?? page) - 1;
  useLateMove({ type, page }, place, onMove);
  const pages = score && {
    score,
    index,
    onIndexChange: (next: number) => {
      if (next !== index) setPage(next + 1);
    },
  };
  return {
    ...version,
    isNotSaved,
    type,
    types: scoreTypesOf(readable),
    onTypeChange: (next: ScoreType) => {
      setPage(1);
      onMove({ type: next, page: 1 });
    },
    place: { type, page: index + 1 },
    pages,
    failure,
    retry,
  };
};

/** The score of a version over the whole screen, which the member turns with the keys, a pedal, a tap or a swipe. */
export default function VersionService({
  onLeave,
  ...props
}: VersionServiceProps) {
  const { _ } = useLingui();
  const { found, known, title, type, types, pages, ...shown } =
    useServiceScore(props);
  const leave = () => onLeave(shown.place);
  useFullScreen(leave);
  useScreenOn();
  const eyebrow = type && {
    ...messages.eyebrow,
    values: { type: _(scoreTypeNames[type]) },
  };
  return (
    <div className="flex h-dvh flex-col">
      {shown.isNotSaved && <NotSaved title={title} />}
      <div className="min-h-0 flex-1">
        <ServiceChrome
          titleAlign="start"
          eyebrow={_(eyebrow ?? messages.title)}
          title={title}
          start={
            <Button
              variant="icon-square"
              aria-label={_(messages.leave)}
              onPress={leave}
            >
              <Icon icon={X} />
            </Button>
          }
          end={
            <>
              {type && types.length > 1 && (
                <TypeMenu
                  types={types}
                  type={type}
                  onTypeChange={shown.onTypeChange}
                />
              )}
              <ThemeToggle />
            </>
          }
          footer={pages ? <PageBar {...pages} /> : undefined}
        >
          {pages ? (
            <Pages {...pages} />
          ) : (
            <div className="flex size-full items-center justify-center p-6">
              <NoPages found={found} known={known} type={type}>
                <NoScore failure={shown.failure} onRetry={shown.retry} />
              </NoPages>
            </div>
          )}
        </ServiceChrome>
      </div>
    </div>
  );
}
