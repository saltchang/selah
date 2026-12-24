import { type RefObject, useEffect, useRef } from "react";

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
export function useSearchShortcut(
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
