import { useRef } from "react";
import { storyViewport } from "../../scripts/story.ts";

export type Size = Readonly<{ width: number; height: number }>;
type FindFrame = () => HTMLIFrameElement;
type Wheel = Readonly<
  Pick<
    WheelEvent,
    "clientX" | "clientY" | "ctrlKey" | "deltaX" | "deltaY" | "metaKey"
  > & { preventDefault: () => void }
>;

const documentOf = (find: FindFrame): Document => {
  const found = find().contentDocument;
  if (found === null) throw new Error("the story is from another origin");
  return found;
};

// A dialog, menu or toast renders outside the story's root, and a fixed element follows the height of the iframe.
const usesViewport = (find: FindFrame): boolean => {
  const { body, defaultView } = documentOf(find);
  for (const element of body.querySelectorAll("*")) {
    const isOutside = element.closest("#storybook-root") === null;
    const isFixed = defaultView?.getComputedStyle(element).position === "fixed";
    const { height } = element.getBoundingClientRect();
    if ((isOutside || isFixed) && height > 1) return true;
  }
  return false;
};

// Measured at the height the story starts with, because a page with min-h-dvh is as high as its iframe.
const contentHeight = (find: FindFrame, base: number): number => {
  const { style } = find();
  const { body, documentElement } = documentOf(find);
  const current = style.height;
  style.height = `${base}px`;
  const height = usesViewport(find)
    ? documentElement.scrollHeight
    : Math.ceil(body.getBoundingClientRect().height);
  style.height = current;
  return height;
};

// The wheel does not leave an iframe, so the frame passes it to the canvas.
const passWheel = (find: FindFrame): void => {
  const pass = (wheel: Wheel): void => {
    wheel.preventDefault();
    const box = find().getBoundingClientRect();
    const ratio = box.width / find().offsetWidth;
    find().dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: wheel.deltaX,
        deltaY: wheel.deltaY,
        ctrlKey: wheel.ctrlKey,
        metaKey: wheel.metaKey,
        clientX: box.left + wheel.clientX * ratio,
        clientY: box.top + wheel.clientY * ratio,
      }),
    );
  };
  documentOf(find).addEventListener("wheel", pass, { passive: false });
};

/** A story in an iframe that is as high as the story. */
export function LiveStory({
  url,
  label,
  size,
  height,
  isPage,
  onSize,
  onHeight,
}: Readonly<{
  url: string;
  label: string;
  size: Size;
  height: number;
  /** A page keeps at least the height of its screen. */
  isPage: boolean;
  /** Runs when the story picks its own viewport. */
  onSize: (size: Size) => void;
  onHeight: (height: number) => void;
}>) {
  const ref = useRef<HTMLIFrameElement>(null);
  const onLoad = () => {
    const frame = ref.current;
    if (frame === null) return;
    const find = () => frame;
    const { body } = documentOf(find);
    const update = () => {
      if (!body.classList.contains("sb-show-main")) return;
      const own = storyViewport(frame.contentWindow?.__STORYBOOK_PREVIEW__);
      if (own !== null && own.width !== size.width) {
        onSize(own);
        return;
      }
      const content = contentHeight(find, size.height);
      onHeight(isPage ? Math.max(size.height, content) : content);
    };
    passWheel(find);
    new ResizeObserver(update).observe(body);
    new MutationObserver(update).observe(body, {
      childList: true,
      attributeFilter: ["class"],
    });
  };
  return (
    <iframe
      // A story that picks its own viewport loads again at that size, so its play function sees one size only.
      key={size.width}
      ref={ref}
      title={label}
      src={url}
      className="block w-full border-0"
      style={{ height }}
      onLoad={onLoad}
    />
  );
}
