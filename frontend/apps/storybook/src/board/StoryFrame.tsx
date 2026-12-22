import { Badge } from "@selah/ui/Badge";
import { use, useEffect, useRef, useState } from "react";
import type { Shot, Size } from "../../scripts/screens.ts";
import { DetailContext } from "./Canvas";
import { LiveStory } from "./LiveStory";

export type View = "live" | "before" | "after";

const useOnCanvas = () => {
  const ref = useRef<HTMLElement>(null);
  const [isOnCanvas, setIsOnCanvas] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries: readonly Readonly<{ isIntersecting: boolean }>[]) =>
        setIsOnCanvas(entries.at(-1)?.isIntersecting ?? false),
    );
    if (ref.current !== null) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, isOnCanvas };
};

const Images = ({
  shots,
  view,
}: Readonly<{ shots: readonly Shot[]; view: "before" | "after" }>) =>
  shots.map(({ name, caption }) => (
    <figure key={name} className="m-0">
      <img
        src={`ui-changes/${name}-${view}.png`}
        alt={`${view === "before" ? "修改前" : "修改後"} ${name}`}
        loading="lazy"
        draggable={false}
        className="max-w-full"
      />
      {caption === "" ? null : (
        <figcaption className="p-2 text-fs-md text-ink-mute">
          {caption}
        </figcaption>
      )}
    </figure>
  ));

export type StoryFrameProps = Readonly<{
  id: string;
  label: string;
  /** The globals of Storybook's toolbar, as in the URL of a story. */
  globals: string;
  size: Size;
  /** A page keeps at least the height of its screen and loads at every zoom. */
  isPage?: boolean;
  view: View;
  /** The screenshots of this frame that ui-check found changed. */
  changed: readonly Shot[];
}>;

/** One story on the canvas: a live iframe while the frame is on the screen, or its screenshots of ui-check. */
export function StoryFrame({
  id,
  label,
  globals,
  size: startSize,
  isPage = false,
  view,
  changed,
}: StoryFrameProps) {
  const { ref, isOnCanvas } = useOnCanvas();
  const isDetail = use(DetailContext);
  const [size, setSize] = useState(startSize);
  const [height, setHeight] = useState(startSize.height);
  const showsImages = view !== "live" && changed.length > 0;
  return (
    <figure
      ref={ref}
      data-story={id}
      className="m-0 flex shrink-0 flex-col gap-3"
      style={{ width: size.width }}
    >
      <figcaption
        className="flex items-center gap-3 text-ink-mute"
        style={{ fontSize: 24 }}
      >
        {label}
        {changed.length > 0 ? <Badge tone="gold">外觀改變</Badge> : null}
      </figcaption>
      <div
        className="bg-paper shadow-card"
        style={{ minHeight: showsImages ? undefined : height }}
      >
        {showsImages ? <Images shots={changed} view={view} /> : null}
        {!showsImages && isOnCanvas && (isPage || isDetail) ? (
          <LiveStory
            url={`iframe.html?id=${id}&viewMode=story&globals=${globals}`}
            label={label}
            size={size}
            height={height}
            isPage={isPage}
            onSize={setSize}
            onHeight={setHeight}
          />
        ) : null}
      </div>
    </figure>
  );
}
