import { Radio, RadioGroup } from "@selah/ui/RadioGroup";
import { useMemo, useState } from "react";
import { isPage, screens, shotsOf } from "../../scripts/screens.ts";
import { Canvas } from "./Canvas";
import { StoryFrame, type StoryFrameProps, type View } from "./StoryFrame";

type Story = Readonly<{ id: string; title: string; name: string }>;
export type BoardData = Readonly<{
  stories: readonly Story[];
  /** The names of the screenshots that ui-check found changed; empty outside the Storybook artifact of a PR. */
  changedShots: readonly string[];
}>;
type Entry = Story & Readonly<{ type: string; tags?: readonly string[] }>;

const COMPONENT_SIZE = { width: 640, height: 720 };
const GAP = 64;
const CANVAS_WIDTH =
  screens.reduce((sum, { frame }) => sum + frame.width, 0) +
  GAP * (screens.length - 1);

const readJson = async <T,>(path: string): Promise<T> => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json() as Promise<T>;
};

/**
 * Reads the stories of the built Storybook that serves the page. It leaves out the Board itself, tagged
 * `!test`, and the stories that only test behaviour, tagged `!dev`.
 */
export const loadBoard = async (): Promise<BoardData> => {
  const [{ entries }, changedShots] = await Promise.all([
    readJson<Readonly<{ entries: Readonly<Record<string, Entry>> }>>(
      "index.json",
    ),
    readJson<readonly string[]>("ui-changes.json"),
  ]);
  return {
    stories: Object.values(entries).filter(
      ({ type, tags = [] }) =>
        type === "story" && tags.includes("test") && tags.includes("dev"),
    ),
    changedShots,
  };
};

const ViewPicker = ({
  view,
  onChange,
}: Readonly<{ view: View; onChange: (view: View) => void }>) => (
  <div className="rounded-md bg-card p-2 shadow-popover">
    <RadioGroup
      label="外觀改變的畫面"
      variant="segmented"
      value={view}
      onChange={(value) => onChange(value as View)}
    >
      <Radio value="live">即時</Radio>
      <Radio value="before">修改前</Radio>
      <Radio value="after">修改後</Radio>
    </RadioGroup>
  </div>
);

const Section = ({
  title,
  frames,
}: Readonly<{ title: string; frames: readonly StoryFrameProps[] }>) => (
  <section className="flex flex-col gap-10">
    <h2 className="m-0 font-semibold" style={{ fontSize: 80 }}>
      {title}
    </h2>
    <div
      className="flex flex-wrap items-start"
      style={{ gap: GAP, width: CANVAS_WIDTH }}
    >
      {frames.map((frame) => (
        <StoryFrame key={`${frame.id} ${frame.label}`} {...frame} />
      ))}
    </div>
  </section>
);

type Group = Readonly<{ title: string; frames: readonly StoryFrameProps[] }>;

const groupsOf = (
  { stories, changedShots }: BoardData,
  shared: Pick<StoryFrameProps, "globals" | "view">,
): readonly Group[] => {
  const changedOf = (id: string) =>
    shotsOf(id).filter(({ name }) => changedShots.includes(name));
  const pages = stories
    .filter(({ id }) => isPage(id))
    .map(({ id, title, name }) => ({
      title: `${title} · ${name}`,
      frames: screens.map(({ name: screen, frame }) => ({
        ...shared,
        id,
        label: `${screen} · ${frame.width} × ${frame.height}`,
        size: frame,
        isPage: true,
        changed: changedOf(id).filter((shot) => shot.screen === screen),
      })),
    }));
  const components = Object.entries(
    Object.groupBy(
      stories.filter(({ id }) => !isPage(id)),
      ({ title }) => title,
    ),
  ).map(([title, group = []]: readonly [string, (readonly Story[])?]) => ({
    title,
    frames: group.map(({ id, name }) => ({
      ...shared,
      id,
      label: name,
      size: COMPONENT_SIZE,
      changed: changedOf(id),
    })),
  }));
  const { changed = [], same = [] } = Object.groupBy(
    [...pages, ...components],
    ({ frames }: Group) =>
      frames.some(({ changed: shots }: StoryFrameProps) => shots.length > 0)
        ? "changed"
        : "same",
  );
  return [...changed, ...same];
};

/** Every page on the six screens and every component story, on one canvas. The changed ones come first. */
export function Board({
  stories,
  changedShots,
  globals,
}: BoardData & Readonly<{ globals: string }>) {
  const [view, setView] = useState<View>("live");
  const groups = useMemo(
    () => groupsOf({ stories, changedShots }, { globals, view }),
    [stories, changedShots, globals, view],
  );
  return (
    <Canvas
      tools={
        changedShots.length > 0 && <ViewPicker view={view} onChange={setView} />
      }
    >
      <div className="flex flex-col gap-32 p-16">
        {groups.map(({ title, frames }) => (
          <Section key={title} title={title} frames={frames} />
        ))}
      </div>
    </Canvas>
  );
}
