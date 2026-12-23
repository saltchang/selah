import { ChevronLeft, Search } from "lucide-react";
import {
  createContext,
  type ReactElement,
  type RefObject,
  use,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Autocomplete,
  Button as AriaButton,
  Dialog,
  Header,
  ListBox,
  ListBoxSection,
  Modal,
  ModalOverlay,
} from "react-aria-components";
import { Button } from "./Button";
import type { Content } from "./content";
import { Description } from "./Field";
import { Icon } from "./Icon";
import { Kbd } from "./Kbd";
import { SearchField, type SearchFieldProps } from "./SearchField";
import { useMediaQuery } from "./useMediaQuery";

// The xl breakpoint of the design tokens.
const WIDE = "(width >= 1200px)";

// Safari sends the Enter that ends a composition after the composition, with this key code and without isComposing.
const COMPOSING_KEY_CODE = 229;

type BoxActions = Readonly<{ close: () => void; focusInput: () => void }>;

const BoxContext = createContext<BoxActions>({
  close: () => {},
  focusInput: () => {},
});

type FieldProps = Pick<
  SearchFieldProps,
  "name" | "label" | "placeholder" | "description" | "validate" | "isDisabled"
>;

export type SearchBoxProps = FieldProps &
  Readonly<{
    /** The text at the start. It gets no suggestions until the member changes it or presses the down arrow. */
    defaultValue?: string;
    /** The text of the button that sends the search. */
    submitLabel: string;
    /** The name of the button that closes the full-screen box. */
    backLabel: string;
    /** Called with the text when the member sends the search instead of choosing a suggestion. */
    onSubmit: (text: string) => void;
    /** What to suggest for the text: Suggestions. The text has no characters that an input method still composes. */
    suggestions: (text: string) => Readonly<ReactElement>;
  }>;

type KeyPress = Readonly<{
  key: string;
  keyCode: number;
  target: unknown;
  nativeEvent: Readonly<{ isComposing: boolean }>;
  preventDefault: () => void;
  stopPropagation: () => void;
}>;

const opensSuggestion = ({ key, target }: KeyPress): boolean =>
  key === "Enter" &&
  target instanceof Element &&
  target.hasAttribute("aria-activedescendant");

type Shortcut = Readonly<{
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  preventDefault: () => void;
}>;

const isSearchShortcut = (event: Shortcut): boolean =>
  event.key.toLowerCase() === "k" &&
  (event.metaKey || event.ctrlKey) &&
  !event.shiftKey &&
  !event.altKey;

/**
 * Runs `open` on ⌘K and Ctrl+K, unless an open dialog hides the element that gets the returned ref. Without `open`, the
 * shortcut moves the focus to the input in the element and selects its text.
 */
function useSearchShortcut(
  open?: () => void,
): RefObject<HTMLDivElement | null> {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKeyDown = (event: Shortcut) => {
      if (!isSearchShortcut(event)) return;
      if (element.current?.closest("[inert], [aria-hidden=true]")) return;
      event.preventDefault();
      const input = element.current?.querySelector("input");
      if (open) open();
      else {
        input?.focus();
        input?.select();
      }
    };
    // React Aria stops the key presses in its fields, so this listens before they do.
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);
  return element;
}

/**
 * The search box of a page, with suggestions while the member types. From 1,200 px the suggestions open below the box.
 * On a narrower screen, the box opens over the full screen. ⌘K and Ctrl+K move the focus to the box.
 */
export function SearchBox({
  defaultValue = "",
  submitLabel,
  backLabel,
  onSubmit,
  suggestions,
  ...field
}: SearchBoxProps) {
  const isWide = useMediaQuery(WIDE);
  const isComposing = useRef(false);
  const [text, setText] = useState(defaultValue);
  const [sought, setSought] = useState("");
  const [isOpen, setOpen] = useState(false);
  const hasSuggestions = isOpen && sought !== "";

  const close = () => setOpen(false);
  // A disabled input loses the focus without a blur event, so nothing else closes the suggestions below it.
  if (isWide && isOpen && field.isDisabled === true) close();
  const seek = (typed: string) => {
    setSought(typed.trim());
    setOpen(true);
  };
  const form = {
    ...field,
    submitLabel,
    text,
    onKeyDown: (event: KeyPress) => {
      // Autocomplete opens the chosen suggestion on key up, so the browser must not submit the form before that.
      if (opensSuggestion(event)) event.preventDefault();
      if (event.key === "Escape" && isOpen && (hasSuggestions || !isWide)) {
        // Chromium clears a search input on Escape.
        event.preventDefault();
        event.stopPropagation();
        close();
      }
      if (event.key === "ArrowDown" && !hasSuggestions && text.trim() !== "") {
        event.preventDefault();
        seek(text);
      }
    },
    onTextChange: (typed: string) => {
      setText(typed);
      if (!isComposing.current) seek(typed);
    },
    onComposition: (composed: string | null) => {
      isComposing.current = composed === null;
      if (composed !== null) seek(composed);
    },
    onSubmit: () => {
      if (text.trim() === "") return;
      close();
      onSubmit(text);
    },
    onClose: close,
    children: hasSuggestions && suggestions(sought),
  };

  if (isWide) return <SearchForm {...form} onLeave={close} />;
  return (
    <>
      <SearchTrigger {...field} text={text} onOpen={() => setOpen(true)} />
      <ModalOverlay
        isOpen={isOpen}
        onOpenChange={setOpen}
        className="selah-search-box-overlay"
      >
        <Modal className="selah-search-box-modal">
          <Dialog aria-label={field.label} className="selah-search-box-screen">
            <SearchForm {...form} back={{ label: backLabel, onPress: close }} />
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}

type PanelProps = BoxActions & Readonly<{ children: Content }>;

function Panel({ children, ...actions }: PanelProps) {
  return (
    // A press on the panel itself keeps the focus in the box, so the panel stays open.
    <div className="selah-search-box-panel" tabIndex={-1}>
      <BoxContext value={actions}>{children}</BoxContext>
    </div>
  );
}

type SearchFormProps = FieldProps &
  Readonly<{
    submitLabel: string;
    text: string;
    onTextChange: (text: string) => void;
    /** Called with null when an input method starts to compose, and with the text of the box when it ends. */
    onComposition: (composed: string | null) => void;
    /** Called for a key press that no input method uses. */
    onKeyDown: (event: KeyPress) => void;
    onSubmit: () => void;
    /** Called when the focus leaves the box and its suggestions. */
    onLeave?: () => void;
    /** The button that closes the full-screen box. With it, the box takes the focus when it opens. */
    back?: Readonly<{ label: string; onPress: () => void }>;
    /** Called when the member chose a suggestion. */
    onClose: () => void;
    /** Suggestions, or nothing. */
    children: Content;
  }>;

function SearchForm({
  submitLabel,
  text,
  onTextChange,
  onComposition,
  onKeyDown,
  onSubmit,
  onLeave,
  back,
  onClose,
  children,
  ...field
}: SearchFormProps) {
  const box = useSearchShortcut();
  const isFullScreen = back !== undefined;
  useEffect(() => {
    if (isFullScreen) box.current?.querySelector("input")?.focus();
  }, [box, isFullScreen]);

  return (
    <search
      className="selah-search-box"
      onKeyDownCapture={(event: KeyPress) => {
        if (event.nativeEvent.isComposing) return;
        if (event.keyCode === COMPOSING_KEY_CODE) event.stopPropagation();
        else onKeyDown(event);
      }}
      onCompositionStart={() => onComposition(null)}
      onCompositionEnd={() =>
        onComposition(box.current?.querySelector("input")?.value ?? "")
      }
      onBlur={({ relatedTarget }: Readonly<{ relatedTarget: unknown }>) => {
        const isInside =
          relatedTarget instanceof Node && box.current?.contains(relatedTarget);
        if (!isInside) onLeave?.();
      }}
    >
      {/* Without a chosen suggestion, Enter sends the search. */}
      <Autocomplete
        disableAutoFocusFirst
        inputValue={text}
        onInputChange={onTextChange}
      >
        <div ref={box} className="selah-search-box-body">
          <form
            className="selah-search-box-form"
            onSubmit={(event: Readonly<{ preventDefault: () => void }>) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            {back === undefined ? null : (
              <Button
                variant="icon"
                aria-label={back.label}
                onPress={back.onPress}
              >
                <Icon icon={ChevronLeft} />
              </Button>
            )}
            <div className="selah-search-box-field">
              <SearchField {...field} isLabelHidden variant="hero" />
            </div>
            <Button type="submit" isDisabled={field.isDisabled}>
              {submitLabel}
            </Button>
          </form>
          {Boolean(children) && (
            <Panel
              close={onClose}
              focusInput={() => box.current?.querySelector("input")?.focus()}
            >
              {children}
            </Panel>
          )}
        </div>
      </Autocomplete>
    </search>
  );
}

/** What a narrow page shows in place of the box. */
function SearchTrigger({
  label,
  placeholder,
  description,
  isDisabled = false,
  text,
  onOpen,
}: FieldProps & Readonly<{ text: string; onOpen: () => void }>) {
  const box = useSearchShortcut(() => {
    if (!isDisabled) onOpen();
  });
  return (
    <search>
      <div ref={box} className="selah-search-box">
        <AriaButton
          className="selah-field-group selah-search-box-trigger"
          data-variant="hero"
          isDisabled={isDisabled}
          onPress={onOpen}
        >
          <Icon icon={Search} />
          <span className="selah-visually-hidden">{label}</span>
          <span
            className="selah-search-box-trigger-text"
            data-empty={text === "" || undefined}
          >
            {text === "" ? placeholder : text}
          </span>
        </AriaButton>
        {description === undefined ? null : (
          <Description>{description}</Description>
        )}
      </div>
    </search>
  );
}

export type SuggestionsProps = Readonly<{
  /** What a screen reader says when the suggestions change, such as how many there are. */
  announcement: string;
  /** The keys that work in the suggestions, which show only next to the box from 1,200 px. */
  hints: readonly Readonly<{ keys: readonly string[]; label: string }>[];
  /** A SuggestionList, or a StateView in its place. */
  children: Content;
}>;

/** What SearchBox shows for a text. */
export function Suggestions({
  announcement,
  hints,
  children,
}: SuggestionsProps) {
  const { focusInput } = use(BoxContext);
  useEffect(() => {
    // The browser drops the focus without a blur event when the element that has it goes away, such as a button to try
    // again. Without the focus in the box, neither Esc nor a press outside closes the suggestions.
    if (document.activeElement === document.body) focusInput();
  });
  return (
    <>
      <div className="selah-search-box-hints">
        {hints.map(({ keys, label }) => (
          <span key={label} className="selah-search-box-hint">
            {keys.map((key) => (
              <Kbd key={key}>{key}</Kbd>
            ))}
            {label}
          </span>
        ))}
      </div>
      <output className="selah-visually-hidden">{announcement}</output>
      {children}
    </>
  );
}

/** The suggestions of SearchBox, in SuggestionSections. Choosing one closes the box. */
export function SuggestionList({ children }: Readonly<{ children: Content }>) {
  const { close } = use(BoxContext);
  return (
    <ListBox className="selah-option-list" onAction={close}>
      {children}
    </ListBox>
  );
}

/** The suggestions of one kind: Options with `href`. */
export function SuggestionSection({
  title,
  children,
}: Readonly<{ title: string; children: Content }>) {
  return (
    <ListBoxSection className="selah-option-section">
      <Header className="selah-option-section-title">{title}</Header>
      {children}
    </ListBoxSection>
  );
}
