// The screen design of issue #120, with made-up data. The stories of the page replace it.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@selah/ui/Badge";
import { Button } from "@selah/ui/Button";
import { Checkbox, CheckboxGroup } from "@selah/ui/CheckboxGroup";
import { Chip, ChipGroup } from "@selah/ui/ChipGroup";
import type { Content } from "@selah/ui/content";
import { Dialog, DialogTrigger } from "@selah/ui/Dialog";
import { Icon } from "@selah/ui/Icon";
import { ChevronDown } from "@selah/ui/icons";
import { Popover } from "@selah/ui/Popover";
import { Sheet, SheetTrigger } from "@selah/ui/Sheet";
import { Slider } from "@selah/ui/Slider";
import { StateView } from "@selah/ui/StateView";
import { text } from "@selah/ui/storyText";
import { screen, userEvent } from "storybook/test";
import { PageTitle } from "web/ui/PageTitle";
import { SearchForm } from "web/ui/SearchForm";
import { nothing, page, withMemberShell } from "./page";

type FacetProps = Readonly<{
  label: string;
  badge?: string;
  children: Content;
}>;

/** A popover from 1,200 px, a dialog from 768 px, and a sheet from the bottom edge below it. */
function Facet({ label, badge, children }: FacetProps) {
  const chip = (
    <Button variant="chip">
      <>
        {label}
        {badge === undefined ? null : <Badge tone="gold-soft">{badge}</Badge>}
        <Icon icon={ChevronDown} size="small" />
      </>
    </Button>
  );
  const content = (
    <>
      <div className="max-h-72 overflow-y-auto p-1">{children}</div>
      <div className="flex justify-end gap-3">
        <Button variant="ghost" isDisabled={badge === undefined}>
          {text("清除", "Clear")}
        </Button>
        <Button slot="close">{text("完成", "Done")}</Button>
      </div>
    </>
  );
  if (matchMedia("(width >= 1200px)").matches)
    return (
      <DialogTrigger>
        {chip}
        <Popover aria-label={label} placement="bottom start">
          {content}
        </Popover>
      </DialogTrigger>
    );
  return matchMedia("(width >= 768px)").matches ? (
    <DialogTrigger>
      {chip}
      <Dialog title={label}>{content}</Dialog>
    </DialogTrigger>
  ) : (
    <SheetTrigger>
      {chip}
      <Sheet title={label}>{content}</Sheet>
    </SheetTrigger>
  );
}

type Options = Readonly<{
  label: string;
  options: readonly string[];
  selected?: readonly string[];
}>;

function OptionsFacet({ label, options, selected = [] }: Options) {
  const [first, ...rest] = selected;
  const more = rest.length === 0 ? "" : ` +${rest.length}`;
  return (
    <Facet
      label={label}
      badge={first === undefined ? undefined : `${first}${more}`}
    >
      <CheckboxGroup
        label={label}
        isLabelHidden
        orientation="horizontal"
        defaultValue={selected}
      >
        {options.map((option) => (
          <Checkbox key={option} value={option}>
            {option}
          </Checkbox>
        ))}
      </CheckboxGroup>
    </Facet>
  );
}

type State = "filled" | "loading" | "error" | "empty";

const states: Readonly<Record<Exclude<State, "filled">, Content>> = {
  loading: (
    <StateView
      state="loading"
      variant="row"
      title={text("正在載入篩選條件…", "Loading the filters…")}
    />
  ),
  error: (
    <StateView
      state="error"
      variant="row"
      title={text("無法連上 selah。", "Could not reach selah.")}
      action={
        <Button variant="secondary">{text("再試一次", "Try again")}</Button>
      }
    />
  ),
  empty: (
    <StateView
      state="empty"
      variant="row"
      title={text(
        "曲庫還沒有可以篩選的資料。",
        "The library has nothing to filter by yet.",
      )}
    />
  ),
};

const facets = (
  <div className="flex flex-wrap items-center gap-2">
    <OptionsFacet
      label={text("調", "Key")}
      options={["A", "B♭", "C", "D", "E♭", "F♯m", "G"]}
      selected={["D", "E♭"]}
    />
    <Facet label="BPM" badge="60–90">
      <Slider<number[]>
        label="BPM"
        defaultValue={[60, 90]}
        minValue={48}
        maxValue={160}
        thumbLabels={[text("最慢", "Slowest"), text("最快", "Fastest")]}
      />
    </Facet>
    <OptionsFacet
      label={text("拍號", "Time signature")}
      options={["3/4", "4/4", "6/8", "12/8"]}
    />
    <OptionsFacet
      label={text("語言", "Language")}
      options={[
        text("繁體中文", "Traditional Chinese"),
        text("閩南語", "Min Nan Chinese"),
        text("英文", "English"),
      ]}
      selected={[text("繁體中文", "Traditional Chinese")]}
    />
    <OptionsFacet
      label={text("主題", "Theme")}
      options={[
        text("恩典", "Grace"),
        text("感恩", "Thanksgiving"),
        text("敬拜", "Worship"),
      ]}
    />
    <OptionsFacet
      label={text("譜種", "Score type")}
      options={[
        text("五線譜", "Staff notation"),
        text("簡譜", "Numbered notation"),
        text("和弦譜", "Chord chart"),
        text("主領譜", "Lead sheet"),
      ]}
    />
  </div>
);

function SearchFiltersDesign({ state }: Readonly<{ state: State }>) {
  return (
    <>
      <SearchForm text="示範" onSearch={nothing} />
      <PageTitle>{text("「示範」的搜尋結果", "Results for “示範”")}</PageTitle>
      <ChipGroup
        aria-label={text("結果的類型", "Result type")}
        selectionMode="single"
        disallowEmptySelection
        defaultSelectedKeys={["all"]}
      >
        <Chip id="all">{text("全部", "All")}</Chip>
        <Chip id="work">{text("作品", "Works")}</Chip>
        <Chip id="person">{text("人物", "People")}</Chip>
        <Chip id="theme">{text("主題", "Themes")}</Chip>
        <Chip id="lyrics">{text("歌詞片段", "Lyrics")}</Chip>
      </ChipGroup>
      <section
        aria-label={text("進階篩選", "Filters")}
        className="flex flex-col gap-3"
      >
        {state === "filled" ? facets : states[state]}
        <div className="flex flex-wrap items-center gap-x-3 text-fs-sm text-ink-soft">
          <p>
            {text(
              "已套用 3 項篩選：D、E♭ · 60–90 BPM · 繁體中文",
              "3 filters: D, E♭ · 60–90 BPM · Traditional Chinese",
            )}
          </p>
          <Button variant="ghost">{text("清除全部", "Clear all")}</Button>
        </div>
      </section>
      <StateView
        state="empty"
        variant="page"
        title={text("沒有符合這些條件的結果", "Nothing matches these filters")}
        description={text(
          "移除一些條件，或清除全部條件。",
          "Remove some filters, or clear them all.",
        )}
        action={<Button>{text("清除全部條件", "Clear all filters")}</Button>}
      />
    </>
  );
}

const meta = {
  title: "Pages/SearchFilters",
  component: SearchFiltersDesign,
  ...page,
  decorators: [withMemberShell("/")],
  args: { state: "filled" },
} satisfies Meta<typeof SearchFiltersDesign>;

export default meta;
type Story = StoryObj<typeof meta>;

const opens = (name: Readonly<RegExp>) => async () => {
  await userEvent.click(await screen.findByRole("button", { name }));
  await screen.findByRole("dialog");
};

export const Default: Story = {};
export const KeyOpen: Story = { play: opens(/^(調|Key)/u) };
export const BpmOpen: Story = { play: opens(/^BPM/u) };
export const Loading: Story = { args: { state: "loading" } };
export const LoadError: Story = { args: { state: "error" } };
export const Empty: Story = { args: { state: "empty" } };
