import { ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Autocomplete,
  Dialog,
  Modal,
  ModalOverlay,
} from "react-aria-components";
import { Button } from "./Button";
import type { Content } from "./content";
import { Icon } from "./Icon";
import { type BoxActions, BoxContext } from "./SearchBoxSuggestions";
import { SearchField, type SearchFieldProps } from "./SearchField";
import { useSearchShortcut } from "./useSearchShortcut";

// Safari sends the Enter that ends a composition after the composition, with this key code and without isComposing.
const COMPOSING_KEY_CODE = 229;

export type SearchBoxFieldProps = Pick<
  SearchFieldProps,
  "name" | "label" | "placeholder" | "description" | "validate" | "isDisabled"
>;

export type KeyPress = Readonly<{
  key: string;
  keyCode: number;
  target: unknown;
  nativeEvent: Readonly<{ isComposing: boolean }>;
  preventDefault: () => void;
  stopPropagation: () => void;
}>;

type PanelProps = BoxActions & Readonly<{ children: Content }>;

function Panel({ children, ...actions }: PanelProps) {
  return (
    // A press on the panel itself keeps the focus in the box, so the panel stays open.
    <div className="selah-search-box-panel" tabIndex={-1}>
      <BoxContext value={actions}>{children}</BoxContext>
    </div>
  );
}

type BackButtonProps = Readonly<{ label: string; onPress: () => void }>;

function BackButton({ label, onPress }: BackButtonProps) {
  return (
    <Button variant="icon" aria-label={label} onPress={onPress}>
      <Icon icon={ChevronLeft} />
    </Button>
  );
}

export type SearchBoxFormProps = SearchBoxFieldProps &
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
    /** True when the member opened the box, which then takes the focus. */
    isOpened: boolean;
    /** The button that closes the full-screen box. */
    back?: BackButtonProps;
    /** Called when the member chose a suggestion. */
    onClose: () => void;
    /** Suggestions, or nothing. */
    children: Content;
  }>;

/** The box with its button and its suggestions. */
function SearchBoxForm({
  submitLabel,
  text,
  onTextChange,
  onComposition,
  onKeyDown,
  onSubmit,
  onLeave,
  isOpened,
  back,
  onClose,
  children,
  ...field
}: SearchBoxFormProps) {
  const box = useSearchShortcut();
  const [takesFocus] = useState(isOpened);
  useEffect(() => {
    if (takesFocus) box.current?.querySelector("input")?.focus();
  }, [box, takesFocus]);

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
            {back === undefined ? null : <BackButton {...back} />}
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

/** SearchBox from 1,200 px, or over the full screen when it gets `back`. SearchBox loads it on its own. */
export default function SearchBoxScreen(props: Readonly<SearchBoxFormProps>) {
  const { back, label, onClose } = props;
  if (back === undefined) return <SearchBoxForm {...props} />;
  return (
    <ModalOverlay
      isOpen
      onOpenChange={onClose}
      className="selah-search-box-overlay"
    >
      <Modal className="selah-search-box-modal">
        <Dialog aria-label={label} className="selah-search-box-screen">
          <SearchBoxForm {...props} />
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
