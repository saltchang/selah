import { createContext, use, useEffect } from "react";
import { Header, ListBox, ListBoxSection } from "react-aria-components";
import type { Content } from "./content";
import { Kbd } from "./Kbd";

export type BoxActions = Readonly<{
  close: () => void;
  focusInput: () => void;
}>;

export const BoxContext = createContext<BoxActions>({
  close: () => {},
  focusInput: () => {},
});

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
