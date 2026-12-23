// The screen design of issue #113, with made-up data. The stories of the real screens replace it.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@selah/ui/Badge";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { DetailLayout } from "@selah/ui/DetailLayout";
import { GridListItem } from "@selah/ui/GridList";
import { Highlight } from "@selah/ui/Highlight";
import { Icon } from "@selah/ui/Icon";
import { Link } from "@selah/ui/Link";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { SortableList, type SortableItem } from "@selah/ui/SortableList";
import { TextField } from "@selah/ui/TextField";
import { LyricSection } from "@selah/ui-domain/LyricSection";
import { text } from "@selah/ui/storyText";
import { Plus, X } from "@selah/ui/icons";
import { nothing } from "./page";

const kinds = {
  verse: () => text("主歌", "Verse"),
  chorus: () => text("副歌", "Chorus"),
  bridge: () => text("橋段", "Bridge"),
};
const sections = [
  {
    id: "1",
    label: "V1",
    kind: "verse",
    lines: ["清晨的光照進小窗", "我把第一句歌輕輕地唱"],
  },
  {
    id: "2",
    label: "C",
    kind: "chorus",
    lines: ["示範的歌，一起唱", "示範的歌，一起唱"],
  },
  {
    id: "3",
    label: "B",
    kind: "bridge",
    lines: ["安靜一拍", "再唱一次"],
  },
] as const;

const order: readonly SortableItem[] = sections.map(({ id, label, lines }) => ({
  id,
  textValue: `${label} · ${lines[0]}`,
}));

const title = "示範詩歌一";
const bar = (current: string) => ({
  back: { label: text("返回", "Back"), onPress: nothing },
  children: (
    <Breadcrumbs>
      <Breadcrumb id="work" href="/works/w1">
        {title}
      </Breadcrumb>
      <Breadcrumb id="here">{current}</Breadcrumb>
    </Breadcrumbs>
  ),
});

function Lyrics({ size }: Readonly<{ size: "page" | "score" }>) {
  return (
    <div lang="zh-Hant">
      {sections.map(({ id, label, kind, lines }) => (
        <LyricSection
          key={id}
          label={`${label} · ${kinds[kind]()}`}
          kind={kind}
          size={size}
          lines={lines.map((lyric) => ({ lyric }))}
        />
      ))}
    </div>
  );
}

function Reading() {
  return (
    <DetailLayout
      title={title}
      bar={bar(text("編號 101", "No. 101"))}
      presentation="page"
    >
      <article className="flex flex-col gap-8 p-6">
        <h1 className="text-fs-3xl font-semibold">{title}</h1>
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <SectionHeading title={text("歌詞", "Lyrics")} size="label" />
            <Link variant="plain" href="/versions/v101/lyrics">
              {text("只看歌詞", "Lyrics only")}
            </Link>
          </div>
          <Lyrics size="page" />
        </section>
      </article>
    </DetailLayout>
  );
}

function Editing() {
  return (
    <DetailLayout
      title={title}
      bar={bar(text("編號 101", "No. 101"))}
      presentation="page"
    >
      <div className="flex flex-col gap-4 p-6">
        <SectionHeading title={text("歌詞", "Lyrics")} size="label" />
        <div className="h-52">
          <SortableList
            aria-label={text("段落的順序", "Order of the sections")}
            items={order}
            onReorder={nothing}
            movedMessage={({ textValue }) => textValue}
          >
            {({ id, textValue }) => (
              <GridListItem key={id} id={id}>
                {textValue}
              </GridListItem>
            )}
          </SortableList>
        </div>
        {sections.map(({ id, label, kind, lines }) => (
          <fieldset
            key={id}
            className="flex flex-col gap-3 border-t border-line pt-4"
          >
            <legend className="sr-only">{label}</legend>
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Select label={text("段落類型", "Section type")} value={kind}>
                  {Object.entries(kinds).map(
                    ([name, kindName]: readonly [string, () => string]) => (
                      <Option key={name} id={name}>
                        {kindName()}
                      </Option>
                    ),
                  )}
                </Select>
              </div>
              <div className="flex-1">
                <TextField label={text("標籤", "Label")} defaultValue={label} />
              </div>
              <Button
                variant="icon"
                aria-label={text(`刪除 ${label}`, `Delete ${label}`)}
              >
                <Icon icon={X} />
              </Button>
            </div>
            <TextField
              label={text("文字", "Text")}
              defaultValue={lines.join("\n")}
              multiline
            />
          </fieldset>
        ))}
        <Button variant="dashed-row">
          <>
            <Icon icon={Plus} />
            {text("新增段落", "Add a section")}
          </>
        </Button>
      </div>
    </DetailLayout>
  );
}

function LyricsOnly() {
  return (
    <DetailLayout
      title={title}
      bar={bar(text("歌詞", "Lyrics"))}
      presentation="page"
    >
      <article className="flex flex-col gap-4 p-6">
        <h1 className="text-center text-fs-3xl font-semibold">{title}</h1>
        <nav
          aria-label={text("段落", "Sections")}
          className="sticky top-16 flex gap-2 overflow-x-auto bg-paper py-3"
        >
          {sections.map(({ id, label }) => (
            <Link key={id} variant="chip" onPress={nothing}>
              {label}
            </Link>
          ))}
        </nav>
        <Lyrics size="score" />
        <p className="text-center text-fs-xs text-ink-mute">
          {text("示範的版權聲明。", "A sample copyright notice.")}
        </p>
      </article>
    </DetailLayout>
  );
}

function SearchHit() {
  return (
    <div className="mx-auto max-w-3xl p-5">
      <Card>
        <div className="flex flex-col gap-2">
          <Link href="/versions/v101">
            {text("編號 101", "Catalog number 101")}
          </Link>
          <p className="flex flex-wrap items-baseline gap-2 text-fs-sm text-ink-soft">
            <Badge tone="gold">{text("歌詞", "Lyrics")}</Badge>
            <span lang="zh-Hant">
              <Highlight
                text="清晨的光照進小窗 我把第一句歌輕輕地唱…"
                match="第一句歌"
              />
            </span>
          </p>
        </div>
      </Card>
    </div>
  );
}

const meta = {
  title: "Pages/VersionLyricsDesign",
  component: Reading,
  tags: ["untranslated"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Reading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const EditingSections: Story = { render: () => <Editing /> };
export const OnlyLyrics: Story = { render: () => <LyricsOnly /> };
export const FoundByLyrics: Story = { render: () => <SearchHit /> };
