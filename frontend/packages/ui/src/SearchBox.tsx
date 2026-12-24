import { Search } from "lucide-react";
import { lazy, type ReactElement, Suspense, useRef, useState } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Description } from "./Field";
import { Icon } from "./Icon";
import type { KeyPress, SearchBoxFieldProps } from "./SearchBoxForm";
import { useMediaQuery } from "./useMediaQuery";
import { useSearchShortcut } from "./useSearchShortcut";

// It is large, and a narrow page needs it only once the member opens the box.
const SearchBoxForm = lazy(() => import("./SearchBoxForm"));

// The xl breakpoint of the design tokens.
const WIDE = "(width >= 1200px)";

export type SearchBoxProps = SearchBoxFieldProps &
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

const opensSuggestion = ({ key, target }: KeyPress): boolean =>
  key === "Enter" &&
  target instanceof Element &&
  target.hasAttribute("aria-activedescendant");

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
    isOpened: isOpen,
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
      close();
      onSubmit(text);
    },
    onClose: close,
    children: hasSuggestions && suggestions(sought),
  };

  const trigger = (
    <SearchTrigger {...field} text={text} onOpen={() => setOpen(true)} />
  );
  if (isWide)
    return (
      <Suspense fallback={trigger}>
        <SearchBoxForm {...form} onLeave={close} />
      </Suspense>
    );
  return (
    <>
      {trigger}
      {isOpen && (
        <Suspense>
          <SearchBoxForm
            {...form}
            back={{ label: backLabel, onPress: close }}
          />
        </Suspense>
      )}
    </>
  );
}

/** What a narrow page shows in place of the box, and a wide page until the box has loaded. */
function SearchTrigger({
  label,
  placeholder,
  description,
  isDisabled = false,
  text,
  onOpen,
}: SearchBoxFieldProps & Readonly<{ text: string; onOpen: () => void }>) {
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
