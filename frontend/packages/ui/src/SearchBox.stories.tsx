import type { Meta, StoryObj } from "@storybook/react-vite";
import { Music, User } from "lucide-react";
import { RouterProvider } from "react-aria-components";
import {
  expect,
  fireEvent,
  fn,
  mocked,
  screen,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { Highlight } from "./Highlight";
import { Option } from "./Option";
import { dark, expectFocusedTarget, viewport } from "./play";
import { SearchBox, type SearchBoxProps } from "./SearchBox";
import {
  SuggestionList,
  Suggestions,
  SuggestionSection,
} from "./SearchBoxSuggestions";
import { StateView } from "./StateView";
import {
  closest,
  expectFocusRing,
  expectTarget,
  type Find,
  tabTo,
} from "./storyChecks";
import { text } from "./storyText";
import { Thumbnail } from "./Thumbnail";

const works = [
  { id: "w1", title: text("奇異恩典", "Amazing Grace"), number: 101 },
  { id: "w2", title: text("恩典夠用", "Grace Is Enough"), number: 215 },
] as const;
const people = [
  { id: "p1", name: text("示範恩典詩班", "Grace Sample Choir") },
] as const;

const hints = [
  { keys: ["↑", "↓"], label: text("移動", "Move") },
  { keys: ["Enter"], label: text("開啟", "Open") },
  { keys: ["Esc"], label: text("關閉", "Close") },
] as const;

const found = (sought: string) => (
  <Suggestions announcement={text("3 筆建議", "3 suggestions")} hints={hints}>
    <SuggestionList>
      <SuggestionSection title={text("作品", "Works")}>
        {works.map(({ id, title, number }) => (
          <Option
            key={id}
            id={id}
            href={`#${id}`}
            textValue={title}
            start={<Thumbnail icon={Music} shape="circle" />}
            description={text(`編號 ${number}`, `Number ${number}`)}
          >
            <Highlight text={title} match={sought} />
          </Option>
        ))}
      </SuggestionSection>
      <SuggestionSection title={text("人物", "People")}>
        {people.map(({ id, name }) => (
          <Option
            key={id}
            id={id}
            href={`#${id}`}
            textValue={name}
            start={<Thumbnail icon={User} shape="circle" tone="neutral" />}
          >
            <Highlight text={name} match={sought} />
          </Option>
        ))}
      </SuggestionSection>
    </SuggestionList>
  </Suggestions>
);

const state = (view: Parameters<typeof StateView>[0]) =>
  fn(() => (
    <Suggestions announcement="" hints={hints}>
      <StateView {...view} />
    </Suggestions>
  ));

const label = text("搜尋曲庫", "Search the library");
const typed = text("恩典", "Grace");

const navigate = fn();

const meta = {
  component: SearchBox,
  decorators: [
    (Box) => <RouterProvider navigate={navigate}>{Box()}</RouterProvider>,
  ],
  beforeEach: () => {
    navigate.mockClear();
  },
  args: {
    label,
    placeholder: text("標題、編號或人名", "Title, number or name"),
    submitLabel: text("搜尋", "Search"),
    backLabel: text("返回", "Back"),
    onSubmit: fn(),
    suggestions: fn(found),
  },
} satisfies Meta<typeof SearchBox>;

export default meta;
type Story = StoryObj<typeof meta>;
type Played = Readonly<{ args: SearchBoxProps }>;

const callsOf = (action: SearchBoxProps["onSubmit"]): readonly unknown[] =>
  mocked(action).mock.calls;
const box = () => screen.getByRole<HTMLInputElement>("searchbox");
/** The box, whose code loads after the page. */
const loadedBox = () => screen.findByRole<HTMLInputElement>("searchbox");
const fieldOf = (find: Find): Find => closest(find, '[role="group"]');
const trigger = () => screen.getByRole("button", { name: new RegExp(label) });
const firstOption = (): Element =>
  screen.getAllByRole("option")[0] ?? screen.getByRole("listbox");
const focusedOption = (): string | null | undefined =>
  document.getElementById(box().getAttribute("aria-activedescendant") ?? "")
    ?.textContent;

const typeInBox = async () => {
  await userEvent.type(await loadedBox(), typed);
  await screen.findByRole("listbox");
};
const openAndType = async () => {
  await userEvent.click(trigger());
  await screen.findByRole("dialog", { name: label });
  await typeInBox();
};

const wide = viewport(1200);
const narrow = viewport(1199);
const wideDark = { globals: { ...wide.globals, ...dark.globals } };
const narrowDark = { globals: { ...narrow.globals, ...dark.globals } };
/** Room for the suggestions below the box in the frame of the Board. */
const roomy: Pick<Story, "decorators"> = {
  decorators: [(Box) => <div className="min-h-120">{Box()}</div>],
};

export const Wide: Story = {
  ...wide,
  play: async () => {
    await loadedBox();
  },
};
export const WideDark: Story = { ...Wide, ...wideDark };

export const WideSuggestions: Story = {
  ...wide,
  ...roomy,
  play: async () => {
    await typeInBox();
    const panel = screen.getByRole("listbox").getBoundingClientRect();
    await expect(panel.top).toBeGreaterThan(
      fieldOf(box)().getBoundingClientRect().bottom,
    );
  },
};
export const WideSuggestionsDark: Story = { ...WideSuggestions, ...wideDark };

export const Narrow: Story = { ...narrow };
export const NarrowDark: Story = { ...Narrow, ...narrowDark };

export const NarrowSuggestions: Story = {
  ...narrow,
  play: async () => {
    await openAndType();
    const { width, height } = screen
      .getByRole("dialog", { name: label })
      .getBoundingClientRect();
    await expect([width, height]).toEqual([innerWidth, innerHeight]);
  },
};
export const NarrowSuggestionsDark: Story = {
  ...NarrowSuggestions,
  ...narrowDark,
};

export const Loading: Story = {
  ...wide,
  ...roomy,
  args: {
    suggestions: state({
      state: "loading",
      title: text("搜尋中…", "Searching…"),
    }),
  },
  play: async () => {
    await userEvent.type(await loadedBox(), typed);
    await screen.findByText(text("搜尋中…", "Searching…"));
  },
};

export const Empty: Story = {
  ...wide,
  ...roomy,
  args: {
    suggestions: state({
      state: "empty",
      title: text("沒有建議", "No suggestions"),
    }),
  },
  play: async () => {
    await userEvent.type(await loadedBox(), typed);
    await screen.findByText(text("沒有建議", "No suggestions"));
  },
};

export const Disabled: Story = {
  ...wide,
  args: {
    isDisabled: true,
    description: text("搜尋需要連線。", "Searching needs a connection."),
  },
  play: async () => {
    await loadedBox();
  },
};
export const NarrowDisabled: Story = { ...narrow, args: Disabled.args };

export const Keyboard: Story = {
  tags: ["!dev"],
  ...wide,
  play: async ({ args }: Played) => {
    await loadedBox();
    await tabTo(box);
    await expectFocusRing(fieldOf(box));
    await expectTarget(fieldOf(box));
    await typeInBox();
    await expect(box()).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(focusedOption()).toContain(works[0].title));
    await expectTarget(firstOption);
    await userEvent.keyboard("{ArrowDown}{ArrowUp}");
    await waitFor(() => expect(focusedOption()).toContain(works[0].title));
    await userEvent.keyboard("{Enter}");
    await expect(navigate.mock.calls).toEqual([["#w1", undefined]]);
    await expect(screen.queryByRole("listbox")).toBeNull();
    await expect(args.onSubmit).not.toHaveBeenCalled();

    await userEvent.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("listbox")).toBeNull();
    await expect(box()).toHaveValue(typed);
    await expect(box()).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await expect(callsOf(args.onSubmit)).toEqual([[typed]]);
  },
};

export const NarrowKeyboard: Story = {
  tags: ["!dev"],
  ...narrow,
  play: async ({ args }: Played) => {
    const closed = trigger();
    await tabTo(trigger);
    await expectFocusRing(trigger);
    await expectTarget(trigger);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(box()).toHaveFocus());
    await expect(closed.closest("[inert], [aria-hidden=true]")).not.toBeNull();
    await userEvent.keyboard(typed);
    await screen.findByRole("listbox");
    await userEvent.tab({ shift: true });
    await expectFocusedTarget("button", text("返回", "Back"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(trigger()).toHaveFocus());

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(box()).toHaveValue(typed));
    await userEvent.click(
      screen.getByRole("button", { name: text("搜尋", "Search") }),
    );
    await expect(callsOf(args.onSubmit)).toEqual([[typed]]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const Pointer: Story = {
  tags: ["!dev"],
  ...wide,
  play: async () => {
    await typeInBox();
    await userEvent.click(
      within(screen.getByRole("listbox")).getAllByRole("option")[2] ?? box(),
    );
    await expect(navigate.mock.calls).toEqual([["#p1", undefined]]);
    await expect(screen.queryByRole("listbox")).toBeNull();

    await typeInBox();
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  },
};

export const Shortcut: Story = {
  tags: ["!dev"],
  ...wide,
  args: { defaultValue: typed },
  play: async () => {
    await loadedBox();
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await expect(box()).toHaveFocus();
    await expect(screen.queryByRole("listbox")).toBeNull();
    box().blur();
    await userEvent.keyboard("{Control>}k{/Control}");
    await expect(box()).toHaveFocus();
    await userEvent.keyboard("{Backspace}");
    await expect(box()).toHaveValue("");
  },
};

export const NarrowShortcut: Story = {
  tags: ["!dev"],
  ...narrow,
  play: async () => {
    await userEvent.keyboard("{Control>}k{/Control}");
    await screen.findByRole("dialog", { name: label });
    await waitFor(() => expect(box()).toHaveFocus());
  },
};

// An input method sends the text it still composes in input events, and the Enter that ends the composition as a
// keydown with isComposing and key code 229.
export const Composing: Story = {
  tags: ["!dev"],
  ...wide,
  play: async ({ args }: Played) => {
    await userEvent.click(await loadedBox());
    await fireEvent.compositionStart(box());
    await fireEvent.input(box(), {
      target: { value: "ㄣ" },
      isComposing: true,
    });
    await fireEvent.input(box(), {
      target: { value: "ㄣㄉㄧㄢˇ" },
      isComposing: true,
    });
    await expect(args.suggestions).not.toHaveBeenCalled();
    await fireEvent.keyDown(box(), {
      key: "Enter",
      keyCode: 229,
      isComposing: true,
    });
    await fireEvent.input(box(), {
      target: { value: "恩典" },
      isComposing: true,
    });
    await fireEvent.compositionEnd(box(), { data: "恩典" });
    await screen.findByRole("listbox");
    await expect(args.suggestions).toHaveBeenCalledWith("恩典");
    await expect(args.suggestions).not.toHaveBeenCalledWith(
      expect.stringMatching(/[ㄅ-ㄩ]/u),
    );
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const Announcement: Story = {
  tags: ["!dev"],
  ...wide,
  play: async () => {
    await typeInBox();
    await expect(
      screen.getByText(text("3 筆建議", "3 suggestions")).tagName,
    ).toBe("OUTPUT");
  },
};
