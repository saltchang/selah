// The screen design of the themes, scripture references and related works of a work, with made-up data.
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { ComboBox } from "@selah/ui/ComboBox";
import { Link } from "@selah/ui/Link";
import { NumberField } from "@selah/ui/NumberField";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { text } from "@selah/ui/storyText";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement } from "react";
import { page } from "./page";

type State = "data" | "editing" | "invalid" | "loading" | "error" | "empty";
type SectionProps = Readonly<{
  title: string;
  state: State;
  children: Readonly<ReactElement>;
}>;

const isEdited = (state: State) => state === "editing" || state === "invalid";

function Content({ title, state, children }: SectionProps) {
  if (state === "loading")
    return (
      <StateView
        state="loading"
        variant="row"
        title={text(`正在載入${title}…`, `Loading ${title}…`)}
      />
    );
  if (state === "error")
    return (
      <StateView
        state="error"
        variant="row"
        title={text("無法連線到 selah。", "selah cannot be reached.")}
        action={
          <Button variant="secondary">{text("再試一次", "Try again")}</Button>
        }
      />
    );
  if (state === "empty")
    return (
      <StateView
        state="empty"
        variant="row"
        title={text(`還沒有${title}。`, `No ${title} yet.`)}
      />
    );
  return children;
}

function Section(props: SectionProps) {
  const { title, state } = props;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <SectionHeading title={title} size="label" />
        <Button variant="chip">
          {isEdited(state)
            ? text("完成", "Done")
            : text(`編輯${title}`, `Edit ${title}`)}
        </Button>
      </div>
      <Content {...props} />
    </section>
  );
}

function RemoveButton({ name }: Readonly<{ name: string }>) {
  return (
    <Button
      variant="chip"
      aria-label={text(`移除「${name}」`, `Remove “${name}”`)}
    >
      {text("移除", "Remove")}
    </Button>
  );
}

function Themes({ state }: Readonly<{ state: State }>) {
  const names = [text("恩典", "Grace"), text("救恩", "Salvation")];
  return (
    <Section title={text("主題", "Themes")} state={state}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-wrap gap-3">
          {names.map((name) => (
            <li key={name} className="flex items-center gap-2">
              <Link href="/" variant="chip">
                {name}
              </Link>
              {isEdited(state) ? <RemoveButton name={name} /> : null}
            </li>
          ))}
        </ul>
        {isEdited(state) ? (
          <form className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <ComboBox
                label={text("新增主題", "Add a theme")}
                description={text(
                  "選既有的主題，或輸入新的主題。",
                  "Choose a theme, or type a new one.",
                )}
                allowsCustomValue
              >
                <Option id="praise">{text("讚美", "Praise")}</Option>
              </ComboBox>
            </div>
            <Button variant="secondary">{text("新增", "Add")}</Button>
          </form>
        ) : null}
      </div>
    </Section>
  );
}

function ScriptureForm({ isInvalid }: Readonly<{ isInvalid: boolean }>) {
  return (
    <form className="flex flex-col gap-4">
      <ComboBox label={text("書卷", "Book")} defaultSelectedKey="eph">
        <Option id="eph">{text("以弗所書", "Ephesians")}</Option>
      </ComboBox>
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label={text("開始的章", "From chapter")}
          defaultValue={2}
          hidesButtons
        />
        <NumberField
          label={text("開始的節（可不填）", "From verse (optional)")}
          defaultValue={8}
          hidesButtons
        />
        <NumberField
          label={text("結束的章（可不填）", "To chapter (optional)")}
          hidesButtons
        />
        <NumberField
          label={text("結束的節（可不填）", "To verse (optional)")}
          defaultValue={isInvalid ? 5 : 9}
          isInvalid={isInvalid}
          errorMessage={text(
            "結束不能在開始之前。",
            "The end cannot be before the start.",
          )}
          hidesButtons
        />
      </div>
      <div>
        <Button variant="secondary">
          {text("新增經文出處", "Add the reference")}
        </Button>
      </div>
    </form>
  );
}

function Scripture({ state }: Readonly<{ state: State }>) {
  const references = [
    text("以弗所書 2:8–9", "Ephesians 2:8–9"),
    text("詩篇 23", "Psalms 23"),
  ];
  return (
    <Section title={text("經文出處", "Scripture references")} state={state}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {references.map((name) => (
            <li
              key={name}
              className="flex min-h-11 items-center justify-between gap-3 text-fs-md text-gold-text"
            >
              {name}
              {isEdited(state) ? <RemoveButton name={name} /> : null}
            </li>
          ))}
        </ul>
        {isEdited(state) ? (
          <ScriptureForm isInvalid={state === "invalid"} />
        ) : null}
      </div>
    </Section>
  );
}

function RelatedWorks({ state }: Readonly<{ state: State }>) {
  const works = [
    [text("示範詩歌二", "Sample song two"), "A Second Sample Hymn"],
    [text("示範詩歌三", "Sample song three"), "A Third Sample Hymn"],
  ] as const;
  return (
    <Section title={text("相關的作品", "Related works")} state={state}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {works.map(([title, subtitle]) => (
            <li
              key={title}
              className="flex items-center justify-between gap-3 py-3"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <Link href="/">{title}</Link>
                <span className="text-fs-xs text-ink-mute">{subtitle}</span>
              </div>
              {isEdited(state) ? <RemoveButton name={title} /> : null}
            </li>
          ))}
        </ul>
        {isEdited(state) ? (
          <Button variant="dashed-row">
            {text("從曲庫選擇作品", "Choose from the library")}
          </Button>
        ) : null}
      </div>
    </Section>
  );
}

function Sections({ state }: Readonly<{ state: State }>) {
  return (
    <article className="flex flex-col gap-8 p-6">
      <h1 className="text-fs-3xl font-semibold">
        {text("示範詩歌一", "Sample song one")}
      </h1>
      <Themes state={state} />
      <Scripture state={state} />
      <RelatedWorks state={state} />
    </article>
  );
}

const meta = {
  title: "Pages/MusicWorkSections",
  component: Sections,
  ...page,
  args: { state: "data" },
} satisfies Meta<typeof Sections>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Editing: Story = { args: { state: "editing" } };
export const Invalid: Story = { args: { state: "invalid" } };
export const Loading: Story = { args: { state: "loading" } };
export const LoadError: Story = { args: { state: "error" } };
export const Empty: Story = { args: { state: "empty" } };
/** A search for the name of a theme: the theme, then the works. The results of the theme look the same without it. */
export const SearchResults: Story = {
  render: () => (
    <div className="flex flex-col gap-6 p-6">
      <h1 className="text-fs-3xl font-semibold">
        {text("「恩典」的搜尋結果", "Search results for “Grace”")}
      </h1>
      <section className="flex flex-col gap-3">
        <SectionHeading title={text("主題", "Themes")} size="label" />
        <div>
          <Link href="/" variant="chip">
            {text("恩典", "Grace")}
          </Link>
        </div>
      </section>
      <Card>
        <h2 className="text-fs-xl">
          <Link href="/">{text("示範詩歌一", "Sample song one")}</Link>
        </h2>
      </Card>
    </div>
  ),
};
